# modules/search_text.py
"""Split text of any supported language into comparable search words."""
import re
import unicodedata

# Words too common to say anything about what a question is asking for
STOP_WORDS = set("""
a an and are as at be by did do does for from has have he how in is it its of on that the this to
was were what when where which who why will with
है हैं था थी थे हो हूं हूँ में से को का की के ने पर और या यह वह ये वे इस उस इन उन तो भी ही कि जो
क्या कब कौन कहां कहाँ कैसे क्यों किसने किस हुआ हुई हुए गया गई गए एक लिए साथ
""".split())

# Chinese and Japanese are written without spaces between words
_UNSPACED = '\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff'
_UNSPACED_RUN = re.compile(f'([{_UNSPACED}]+)')

# Accents are often left out when typing, and so are the dots of Hindi letters like ज़.
# The last two are invisible joiners.
_IGNORED_MARKS = dict.fromkeys([*range(0x300, 0x370), 0x93c, 0x200c, 0x200d])


def _normalize(text):
    text = unicodedata.normalize('NFKD', text.casefold()).translate(_IGNORED_MARKS)
    text = unicodedata.normalize('NFC', text)
    characters = []
    for character in text:
        category = unicodedata.category(character)
        if category == 'Nd':
            characters.append(str(unicodedata.digit(character)))  # ५ and 5 are the same
        elif category[0] in 'LM':  # vowel signs are marks, and part of the word
            characters.append(character)
        else:
            characters.append(' ')
    return ''.join(characters)


def search_words(text):
    """Every word of the text, in order, in a form that can be compared"""
    words = []
    for word in _normalize(text or '').split():
        for part in _UNSPACED_RUN.split(word):
            if len(part) < 2:
                if _UNSPACED_RUN.fullmatch(part):
                    words.append(part)
            elif _UNSPACED_RUN.fullmatch(part):
                words.extend(part[i:i + 2] for i in range(len(part) - 1))
            else:
                words.append(part)
    return words


_STOP_WORDS = {word for stop_word in STOP_WORDS for word in _normalize(stop_word).split()}


def keywords(text):
    """The words of the text without the very common ones"""
    return [word for word in search_words(text) if word not in _STOP_WORDS]
