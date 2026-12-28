// Global Variables
let transcriptsList = [];
let sentimentHistory = JSON.parse(localStorage.getItem('sentimentHistory')) || [];
let currentInputMode = 'transcript';
let currentTranscriptData = null;
let currentSentimentResult = null;
let currentAnalyzedText = '';
let emotionChart = null;
let currentChartType = 'bar';

function updateStatsDisplay() {
    document.getElementById('totalAnalyses').textContent = sentimentHistory.length;
    document.getElementById('positiveCount').textContent = sentimentHistory.filter(s => s.sentiment === 'Positive').length;
    document.getElementById('neutralCount').textContent = sentimentHistory.filter(s => s.sentiment === 'Neutral').length;
    document.getElementById('negativeCount').textContent = sentimentHistory.filter(s => s.sentiment === 'Negative').length;
    document.getElementById('recentCount').textContent = sentimentHistory.length;

    const recentList = document.getElementById('recentList');
    if (sentimentHistory.length === 0) {
        recentList.innerHTML = '<div class="empty-state"><i class="fas fa-chart-line"></i><p>No analyses yet</p></div>';
    } else {
        recentList.innerHTML = sentimentHistory.slice(0, 5).map(s => {
            const icon = s.sentiment === 'Positive' ? 'fa-smile' : s.sentiment === 'Negative' ? 'fa-frown' : 'fa-meh';
            const color = s.sentiment === 'Positive' ? 'rgba(127,214,164,.18)' : s.sentiment === 'Negative' ? 'rgba(255,123,116,.18)' : 'rgba(240,192,104,.18)';
            return `<div class="recent-item"><div class="recent-badge" style="background: ${color};"><i class="fas ${icon}"></i></div><div class="recent-text">${escapeHtml(s.sentiment)}</div><div class="recent-time">${new Date(s.timestamp).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</div></div>`;
        }).join('');
    }
}
updateStatsDisplay();

async function loadTranscripts() {
    try {
        const response = await fetch('/api/transcripts');
        const data = await response.json();
        if (data.success && data.transcripts) {
            transcriptsList = data.transcripts;
            const select = document.getElementById('transcriptSelect');
            let options = '<option value="">Choose a transcript...</option>';
            transcriptsList.forEach(t => { options += `<option value="${t.id}">${escapeHtml(t.title || t.filename)} - ${escapeHtml(t.language_name || 'English')}</option>`; });
            select.innerHTML = options;
        }
    } catch (error) { console.error('Failed to load transcripts:', error); }
}

async function loadSelectedTranscript() {
    const selectedId = document.getElementById('transcriptSelect').value;
    if (!selectedId) return;
    window.currentTranscriptId = Number(selectedId);
    localStorage.setItem('currentTranscriptId', String(selectedId));
    try {
        const response = await fetch(`/api/transcripts/${selectedId}`);
        const data = await response.json();
        if (data.success && data.transcript) {
            currentTranscriptData = data.transcript;
            let fullText = '';
            if (currentTranscriptData.full_data?.segments) fullText = currentTranscriptData.full_data.segments.map(s => s.text).join(' ');
            else if (currentTranscriptData.segments) fullText = currentTranscriptData.segments.map(s => s.text).join(' ');
            document.getElementById('transcriptText').value = fullText;
            updateCharCount();
            document.getElementById('transcriptPreview').innerHTML = `<i class="fas fa-check-circle"></i> Loaded: ${escapeHtml(currentTranscriptData.title)}`;
            setTimeout(() => document.getElementById('transcriptPreview').innerHTML = '', 3000);
        }
    } catch (error) { showNotification('Failed to load transcript', 'error'); }
}

function switchInputTab(mode) {
    currentInputMode = mode;
    document.querySelectorAll('.input-tab').forEach(t => t.classList.remove('active'));
    if (mode === 'transcript') {
        document.querySelector('.input-tab:first-child').classList.add('active');
        document.getElementById('transcriptSelector').classList.add('active');
        document.getElementById('textAreaContainer').classList.remove('active');
    } else {
        document.querySelector('.input-tab:last-child').classList.add('active');
        document.getElementById('textAreaContainer').classList.add('active');
        document.getElementById('transcriptSelector').classList.remove('active');
    }
}

function updateCharCount() { document.getElementById('charCounter').textContent = `${document.getElementById('transcriptText').value.length} characters`; }
document.getElementById('transcriptText').addEventListener('input', updateCharCount);

async function analyzeSentiment() {
    let text = document.getElementById('transcriptText').value.trim();
    if (!text) { showNotification('Please enter text', 'error'); return; }
    currentAnalyzedText = text;
    document.getElementById('progressSection').style.display = 'block';
    document.getElementById('analyzeBtn').disabled = true;
    try {
        let progress = 0, interval = setInterval(() => { progress += 10; if (progress <= 90) updateProgress(progress, 'Analyzing...'); }, 300);
        const response = await fetch('/api/sentiment', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ transcript: text }) });
        clearInterval(interval);
        const data = await response.json();
        if (data.success) {
            updateProgress(100, 'Complete!');
            setTimeout(() => {
                document.getElementById('progressSection').style.display = 'none';
                displaySentimentResults(data.result);
                document.getElementById('analyzeBtn').disabled = false;
            }, 500);
        } else throw new Error(data.error || 'Analysis failed');
    } catch (error) {
        document.getElementById('progressSection').style.display = 'none';
        showNotification(error.message, 'error');
        document.getElementById('analyzeBtn').disabled = false;
    }
}

function updateProgress(p, s) {
    document.getElementById('progressBar').style.width = `${p}%`;
    document.getElementById('progressPercentage').textContent = `${p}%`;
    document.getElementById('progressStatus').innerHTML = `<i class="fas fa-circle-notch fa-spin"></i><span>${s}</span>`;
}

function generateExplanation(emotions) {
    const [name, score] = Object.entries(emotions).sort((a, b) => b[1] - a[1])[0];
    return score > 0 ? `The strongest emotion is ${name.toLowerCase()}, at ${Math.round(score * 100)}%.` : 'No strong emotion was found.';
}

function generateTimeline(text) {
    const sentences = text.split(/[.!?]+/).filter(s => s.trim().length > 20);
    const segments = Math.min(sentences.length, 20);
    document.getElementById('timelineRange').textContent = `${segments} segments`;

    if (segments === 0) {
        document.getElementById('timelineBars').innerHTML = '<div class="empty-state"><i class="fas fa-chart-line"></i><p>Not enough text for timeline</p></div>';
        return;
    }

    let bars = '';
    for (let i = 0; i < segments; i++) {
        const sent = sentences[i];
        let sentimentScore = 0;
        const posWords = ['great','good','love','excellent','amazing','happy','best','wonderful','fantastic','awesome','perfect'];
        const negWords = ['bad','terrible','awful','hate','issues','problems','frustrated','angry','disappointed','worried'];
        const words = sent.toLowerCase().split(/\s+/);
        words.forEach(w => { if(posWords.includes(w)) sentimentScore += 0.15; if(negWords.includes(w)) sentimentScore -= 0.15; });
        sentimentScore = Math.min(0.8, Math.max(-0.8, sentimentScore));
        const height = 30 + Math.abs(sentimentScore) * 70;
        const color = sentimentScore > 0.2 ? '#7fd6a4' : sentimentScore < -0.2 ? '#ff7b74' : '#f0c068';
        const sentimentText = sentimentScore > 0.2 ? 'Positive' : sentimentScore < -0.2 ? 'Negative' : 'Neutral';
        bars += `<div class="timeline-bar" style="height: ${height}px; background: ${color};" title="Segment ${i+1}: ${escapeHtml(sentimentText)} (${Math.round(sentimentScore*100)}%)"></div>`;
    }
    document.getElementById('timelineBars').innerHTML = bars;
}

function updateEmotionChart(emotionScores) {
    const labels = ['Angry', 'Frustrated', 'Happy', 'Sad', 'Anxious', 'Excited', 'Calm', 'Surprised'];
    const data = [emotionScores.angry||0, emotionScores.frustrated||0, emotionScores.happy||0, emotionScores.sad||0, emotionScores.anxious||0, emotionScores.excited||0, emotionScores.calm||0, emotionScores.surprised||0];
    const colors = ['#ff7b74', '#ff9d5c', '#7fd6a4', '#8fb8de', '#b39ddb', '#e79ac0', '#86cfd0', '#f0c068'];
    const ctx = document.getElementById('emotionChart').getContext('2d');
    if (emotionChart) emotionChart.destroy();
    let config = {
        type: currentChartType,
        data: { labels, datasets: [{ label: 'Emotion Intensity', data, backgroundColor: colors, borderWidth: 0 }] },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: currentChartType === 'pie' || currentChartType === 'doughnut', position: 'bottom', labels: { color: '#d6d3d1', font: { size: 13 } } }, tooltip: { callbacks: { label: (ctx) => `${ctx.label}: ${Math.round(ctx.raw * 100)}%` } } } }
    };
    if (currentChartType === 'bar') config.options.scales = { y: { beginAtZero: true, max: 1, ticks: { callback: (v) => `${Math.round(v*100)}%`, color: '#a3a09e' }, grid: { color: 'rgba(255,255,255,.08)' } }, x: { ticks: { color: '#d6d3d1' } } };
    if (currentChartType === 'radar') config.options.scales = { r: { beginAtZero: true, max: 1, ticks: { stepSize: 0.2, color: '#a3a09e' }, grid: { color: 'rgba(255,255,255,.08)' } } };
    emotionChart = new Chart(ctx, config);
}

function switchChartType(type) {
    currentChartType = type;
    document.querySelectorAll('.chart-type-btn').forEach(btn => btn.classList.remove('active'));
    event.currentTarget.classList.add('active');
    if (currentSentimentResult && currentSentimentResult.emotion_scores) updateEmotionChart(currentSentimentResult.emotion_scores);
}

function displaySentimentResults(result) {
    currentSentimentResult = result;
    document.getElementById('resultsColumn').style.display = 'grid';
    document.getElementById('resultsEmpty').hidden = true;
    const sentiment = result.sentiment || 'Neutral';
    const polarity = result.polarity_score || 0;
    const scorePercent = Math.round((polarity + 1) * 50);
    const emotionScores = result.emotion_scores || { angry:0, frustrated:0, happy:0, sad:0, anxious:0, excited:0, calm:0, surprised:0 };
    document.getElementById('sentimentBadge').textContent = sentiment;
    document.getElementById('sentimentBadge').className = `sentiment-badge badge-${sentiment.toLowerCase()}`;
    const offset = 471 - (scorePercent/100)*471;
    document.querySelector('.meter-fill').setAttribute('stroke-dashoffset', offset);
    document.getElementById('sentimentScore').textContent = scorePercent+'%';
    document.getElementById('sentimentScoreText').textContent = sentiment;
    document.getElementById('explanationText').textContent = result.explanation || generateExplanation(emotionScores);

    const confidence = Math.round((result.confidence || 0) * 100);
    document.getElementById('confidenceMeter').hidden = !confidence;
    document.getElementById('confidenceValue').textContent = `${confidence}%`;
    document.getElementById('confidenceFill').style.width = `${confidence}%`;

    // Emotion Grid
    const emotions = [{name:'Angry',key:'angry',color:'#ff7b74',icon:'fa-angry'},{name:'Frustrated',key:'frustrated',color:'#ff9d5c',icon:'fa-frown'},{name:'Happy',key:'happy',color:'#7fd6a4',icon:'fa-smile'},{name:'Sad',key:'sad',color:'#8fb8de',icon:'fa-sad-tear'},{name:'Anxious',key:'anxious',color:'#b39ddb',icon:'fa-face-frown'},{name:'Excited',key:'excited',color:'#e79ac0',icon:'fa-grin-stars'},{name:'Calm',key:'calm',color:'#86cfd0',icon:'fa-water'},{name:'Surprised',key:'surprised',color:'#f0c068',icon:'fa-surprise'}];
    document.getElementById('emotionGrid').innerHTML = emotions.map(e => { let score = emotionScores[e.key]||0; return `<div class="emotion-item"><div class="emotion-name"><i class="fas ${e.icon}"></i> ${e.name}</div><div class="emotion-bar"><div class="emotion-fill" style="width:${score*100}%; background:${e.color};"></div></div><div class="emotion-value">${Math.round(score*100)}%</div></div>`; }).join('');

    // Timeline
    generateTimeline(currentAnalyzedText);

    // Chart
    updateEmotionChart(emotionScores);

    // Key Emotional Phrases
    const phrases = [];
    const posPhrases = ['great job', 'excellent work', 'well done', 'good idea', 'love it', 'fantastic', 'amazing', 'impressive', 'outstanding', 'perfect', 'brilliant', 'wonderful', 'awesome', 'superb', 'very good', 'nice work'];
    const negPhrases = ['bad idea', 'not working', 'issues with', 'problems with', 'frustrated with', 'concerned about', 'worried', 'terrible', 'awful', 'disappointed', 'poor', 'difficult', 'challenging', 'not good', 'very bad'];
    posPhrases.forEach(p => { if(currentAnalyzedText.toLowerCase().includes(p)) phrases.push({ text: p, score: 0.75 }); });
    negPhrases.forEach(p => { if(currentAnalyzedText.toLowerCase().includes(p)) phrases.push({ text: p, score: -0.65 }); });

    // Also extract custom phrases based on sentiment words
    const words = currentAnalyzedText.toLowerCase().split(/\s+/);
    for(let i = 0; i < words.length - 2; i++) {
        const phrase = words.slice(i, i+3).join(' ');
        if((phrase.includes('great') || phrase.includes('good') || phrase.includes('love')) && !phrases.some(p => p.text === phrase)) {
            phrases.push({ text: phrase, score: 0.6 });
        }
        if((phrase.includes('bad') || phrase.includes('issue') || phrase.includes('problem')) && !phrases.some(p => p.text === phrase)) {
            phrases.push({ text: phrase, score: -0.55 });
        }
    }

    const uniquePhrases = [];
    phrases.forEach(p => { if(!uniquePhrases.some(ex => ex.text === p.text)) uniquePhrases.push(p); });
    const topPhrases = uniquePhrases.sort((a,b) => Math.abs(b.score) - Math.abs(a.score)).slice(0, 8);

    document.getElementById('phrasesCount').textContent = `${topPhrases.length} phrases`;
    if(topPhrases.length === 0) {
        document.getElementById('phrasesList').innerHTML = '<div class="empty-state"><i class="fas fa-quote-right"></i><p>No emotional phrases detected</p></div>';
    } else {
        document.getElementById('phrasesList').innerHTML = topPhrases.map(p => {
            const scoreClass = p.score > 0 ? 'score-positive' : 'score-negative';
            return `<div class="phrase-item"><div class="phrase-score ${scoreClass}"><i class="fas ${p.score > 0 ? 'fa-smile' : 'fa-frown'}"></i></div><div class="phrase-text">"${escapeHtml(p.text)}"</div></div>`;
        }).join('');
    }

    // Save to history
    sentimentHistory.unshift({ id: Date.now(), sentiment: sentiment, timestamp: new Date().toISOString() });
    localStorage.setItem('sentimentHistory', JSON.stringify(sentimentHistory.slice(0, 20)));
    updateStatsDisplay();
}

function exportSentimentData(format) {
    if (!currentSentimentResult) { showNotification('No data to export', 'error'); return; }
    const fileName = `sentiment_${new Date().toISOString().slice(0,10)}`;
    if (format === 'json') {
        const data = { sentiment: currentSentimentResult, text: currentAnalyzedText.substring(0, 500) };
        downloadFile(JSON.stringify(data, null, 2), `${fileName}.json`, 'application/json');
    } else if (format === 'csv') {
        const csv = `Sentiment,${currentSentimentResult.sentiment}\nPolarity,${currentSentimentResult.polarity_score}\nConfidence,${currentSentimentResult.confidence ?? ''}`;
        downloadFile(csv, `${fileName}.csv`, 'text/csv');
    } else {
        const doc = `<html><body><h1>Sentiment Report</h1><p>Sentiment: ${currentSentimentResult.sentiment}</p><p>Score: ${currentSentimentResult.polarity_score}</p><p>Generated: ${new Date().toLocaleString()}</p></body></html>`;
        downloadFile(doc, `${fileName}.doc`, 'application/msword');
    }
    showNotification('Exported!', 'success');
}

function copyResults() {
    if (!currentSentimentResult) return;
    const text = `Sentiment Analysis Results\n------------------------\nSentiment: ${currentSentimentResult.sentiment}\nPolarity Score: ${currentSentimentResult.polarity_score}\nAnalysis Time: ${new Date().toLocaleString()}\n\nExplanation: ${document.getElementById('explanationText').textContent}`;
    navigator.clipboard.writeText(text);
    showNotification('Copied!', 'success');
}

function downloadFile(content, filename, type) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
}

document.addEventListener('DOMContentLoaded', async () => {
    await loadTranscripts();
});
