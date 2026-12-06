import torch
from transformers import AutoModelForSequenceClassification, AutoTokenizer, XLMRobertaTokenizer

class ToxicMaskingEngine:
    def __init__(self, model_path="sindhya-arun/fine-tuned-multilingual-model", threshold=0.5):
        self.threshold = threshold
        
        # Load tokenizer safely
        try:
            self.tokenizer = XLMRobertaTokenizer.from_pretrained(model_path)
        except Exception:
            self.tokenizer = AutoTokenizer.from_pretrained(model_path, use_fast=False)
            
        self.model = AutoModelForSequenceClassification.from_pretrained(model_path)
        self.model.eval()

        # Cross-lingual toxic word dictionary
        self.toxic_lexicon = set([
            # Tanglish / Tamil Profanity & Insults
            "mairu", "poda", "podi", "loosu", "mental", "saavu", "baadu", "sunni", 
            "omala", "thevadiya", "poolu", "kamina", "dai",
            
            # Hinglish / Hindi Profanity & Insults
            "chutiya", "gaand", "bhenchod", "maderchod", "kutta", "kamina", 
            "pagal", "bakwas", "gadha", "harami", "raand",
            
            # English Insults & Swear Words
            "fool", "donkey", "stupid", "idiot", "useless", "ashamed", "foolish", 
            "shut", "hate", "bitch", "bastard", "fuck", "shit", "bullshit"
        ])

        # Complete set of abusive, hostile, obscene, and aggressive emojis
        self.toxic_emojis = [
            "😡", "🤬", "👿", "💀", "☠️", "🤮", "🤢", "💩", 
            "🤡", "👺", "👹", "🖕", "🤐", "🤫", "👊", "🤛", 
            "🥊", "🔪", "💣", "👎", "🚫"
        ]

    def predict(self, text):
        if not text or not text.strip():
            return {
                "toxicity_score": 0.0,
                "is_toxic": False,
                "masked": text
            }

        inputs = self.tokenizer(text, return_tensors="pt", truncation=True, padding=True)
        
        with torch.no_grad():
            outputs = self.model(**inputs)
            
        # Toxicity percentage score
        logits = outputs.logits
        probs = torch.softmax(logits, dim=-1)
        
        if probs.shape[-1] > 1:
            toxicity_score = probs[0][1].item() * 100
        else:
            toxicity_score = torch.sigmoid(logits[0][0]).item() * 100

        is_toxic = toxicity_score >= (self.threshold * 100)

        # Targeted Masking Logic
        words = text.split()
        final_masked_words = []
        
        for word in words:
            clean_word = word.lower().strip(".,!?\"'#()[]{}")
            
            # Check if any character in the word is in the toxic emoji list
            has_toxic_emoji = any(emoji in word for emoji in self.toxic_emojis)
            
            if clean_word in self.toxic_lexicon or has_toxic_emoji:
                masked_word = ""
                for char in word:
                    # Mask both toxic characters/letters and toxic emojis into '*'
                    if char in self.toxic_emojis or char.isalnum():
                        masked_word += "*"
                    else:
                        masked_word += char
                final_masked_words.append(masked_word)
            else:
                final_masked_words.append(word)
                
        masked_output = " ".join(final_masked_words)

        return {
            "toxicity_score": round(toxicity_score, 2),
            "is_toxic": is_toxic,
            "masked": masked_output
        }