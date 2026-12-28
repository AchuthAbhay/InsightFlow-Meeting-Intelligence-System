"""
AssemblyAI Universal Streaming bridge for server-side live transcription.

Proxies browser PCM audio to wss://streaming.assemblyai.com/v3/ws and forwards
Turn events back to the client and LiveTranscriptionModule.
"""

import json
import logging
import threading
from queue import Empty, Queue
from typing import Callable, Dict, Optional
from urllib.parse import urlencode

import websocket

logger = logging.getLogger(__name__)

STREAMING_HOST = "streaming.assemblyai.com"
STREAMING_PATH = "/v3/ws"


class AssemblyAIStreamingSession:
    """One live session bridged to AssemblyAI streaming STT."""

    def __init__(
        self,
        api_key: str,
        *,
        speech_model: str = "u3-rt-pro",
        sample_rate: int = 16000,
        on_partial: Optional[Callable[[str], None]] = None,
        on_final: Optional[Callable[[str, float], None]] = None,
        on_error: Optional[Callable[[str], None]] = None,
        on_begin: Optional[Callable[[str], None]] = None,
    ):
        self.api_key = api_key
        self.speech_model = speech_model
        self.sample_rate = sample_rate
        self.on_partial = on_partial
        self.on_final = on_final
        self.on_error = on_error
        self.on_begin = on_begin

        self._audio_queue: Queue = Queue()
        self._ws: Optional[websocket.WebSocketApp] = None
        self._ws_thread: Optional[threading.Thread] = None
        self._sender_thread: Optional[threading.Thread] = None
        self._stop_event = threading.Event()
        self._connected = threading.Event()
        self._terminated = threading.Event()
        self._unfinished_text = ""
        self._text_lock = threading.Lock()
        self.assemblyai_session_id: Optional[str] = None

    def _build_url(self) -> str:
        params = urlencode({
            "speech_model": self.speech_model,
            "sample_rate": self.sample_rate,
        })
        return f"wss://{STREAMING_HOST}{STREAMING_PATH}?{params}"

    def start(self, timeout: float = 12.0) -> bool:
        """Open WebSocket to AssemblyAI and wait until ready."""
        if self._ws_thread and self._ws_thread.is_alive():
            return self._connected.is_set()

        url = self._build_url()

        def on_open(ws):
            self._sender_thread = threading.Thread(
                target=self._send_audio_loop,
                args=(ws,),
                daemon=True,
            )
            self._sender_thread.start()
            self._connected.set()
            logger.info("AssemblyAI streaming connected (model=%s)", self.speech_model)

        def on_message(ws, message):
            try:
                data = json.loads(message)
            except json.JSONDecodeError:
                logger.warning("Non-JSON message from AssemblyAI")
                return

            msg_type = data.get("type")
            if msg_type == "Begin":
                self.assemblyai_session_id = data.get("id")
                if self.on_begin and self.assemblyai_session_id:
                    self.on_begin(self.assemblyai_session_id)
            elif msg_type == "Turn":
                text = (data.get("transcript") or "").strip()
                if not text:
                    return
                finished = bool(data.get("end_of_turn"))
                with self._text_lock:
                    self._unfinished_text = "" if finished else text
                if finished:
                    if self.on_final:
                        self.on_final(text, float(data.get("confidence", 1.0) or 1.0))
                elif self.on_partial:
                    self.on_partial(text)
            elif msg_type == "Termination":
                logger.info(
                    "AssemblyAI stream terminated (audio=%ss)",
                    data.get("audio_duration_seconds"),
                )
                self._terminated.set()
            elif msg_type == "Error":
                err = data.get("error") or data.get("message") or "AssemblyAI streaming error"
                logger.error("AssemblyAI streaming error: %s", err)
                if self.on_error:
                    self.on_error(str(err))

        def on_error_handler(ws, error):
            logger.error("AssemblyAI WebSocket error: %s", error)
            if self.on_error:
                self.on_error(str(error))

        def on_close(ws, close_status_code, close_msg):
            self._connected.clear()
            self._stop_event.set()
            self._terminated.set()
            self._keep_unfinished_text()
            logger.info("AssemblyAI WebSocket closed: %s %s", close_status_code, close_msg)

        self._stop_event.clear()
        self._connected.clear()
        self._terminated.clear()
        self._ws = websocket.WebSocketApp(
            url,
            header={"Authorization": self.api_key},
            on_open=on_open,
            on_message=on_message,
            on_error=on_error_handler,
            on_close=on_close,
        )
        self._ws_thread = threading.Thread(target=self._ws.run_forever, daemon=True)
        self._ws_thread.start()
        return self._connected.wait(timeout=timeout)

    def _send_audio_loop(self, ws):
        while not self._stop_event.is_set():
            try:
                chunk = self._audio_queue.get(timeout=0.1)
            except Empty:
                continue
            if chunk is None:
                break
            try:
                ws.send(chunk, websocket.ABNF.OPCODE_BINARY)
            except Exception as exc:
                logger.error("Failed to send audio to AssemblyAI: %s", exc)
                if self.on_error:
                    self.on_error(f"Audio send failed: {exc}")
                break

    def send_audio(self, pcm_bytes: bytes) -> None:
        if pcm_bytes and not self._stop_event.is_set() and self._connected.is_set():
            self._audio_queue.put(pcm_bytes)

    def _keep_unfinished_text(self) -> None:
        """Save the words of a turn that never got its final version."""
        with self._text_lock:
            text, self._unfinished_text = self._unfinished_text, ""
        if text and self.on_final:
            self.on_final(text, 0.0)

    def stop(self) -> None:
        """Send the remaining audio, then wait for the last finished text."""
        self._audio_queue.put(None)
        if self._sender_thread and self._sender_thread.is_alive():
            self._sender_thread.join(timeout=3.0)
        self._stop_event.set()

        if self._ws and getattr(self._ws, "sock", None) and self._ws.sock.connected:
            try:
                self._ws.send(json.dumps({"type": "Terminate"}))
            except Exception:
                pass
            # AssemblyAI sends the final text of the open turn before "Termination"
            self._terminated.wait(timeout=6.0)
            try:
                self._ws.close()
            except Exception:
                pass

        if self._ws_thread and self._ws_thread.is_alive():
            self._ws_thread.join(timeout=3.0)

        self._keep_unfinished_text()
        self._connected.clear()


_registry: Dict[str, AssemblyAIStreamingSession] = {}
_registry_lock = threading.Lock()


def register_stream(session_id: str, stream: AssemblyAIStreamingSession) -> None:
    with _registry_lock:
        existing = _registry.pop(session_id, None)
        if existing:
            existing.stop()
        _registry[session_id] = stream


def get_stream(session_id: str) -> Optional[AssemblyAIStreamingSession]:
    with _registry_lock:
        return _registry.get(session_id)


def remove_stream(session_id: str) -> None:
    with _registry_lock:
        stream = _registry.pop(session_id, None)
    if stream:
        stream.stop()


def is_stream_active(session_id: str) -> bool:
    stream = get_stream(session_id)
    return bool(stream and stream._connected.is_set())
