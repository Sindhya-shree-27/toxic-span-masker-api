from fastapi import FastAPI
from pydantic import BaseModel
from fastapi.middleware.cors import CORSMiddleware
import uvicorn
import os

# Import your actual ToxicMaskingEngine from model_engine.py
from model_engine import ToxicMaskingEngine

# Initialize FastAPI app
app = FastAPI()

# Enable CORS so the Chrome extension can communicate with the backend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Initialize your model engine once when the server starts up
print("Loading DistilBERT Toxic Masking Engine...")
masking_engine = ToxicMaskingEngine()
print("Model Engine loaded successfully!")

class TextPayload(BaseModel):
    text: str

@app.post("/mask")
async def mask_text(payload: TextPayload):
    # 1. Run your actual model prediction engine on the incoming text
    prediction_result = masking_engine.predict(payload.text)

    # 2. Extract the masked string and return it to the extension
    masked_string = prediction_result.get("masked", payload.text)

    return {"masked_text": masked_string}

# Prevent Windows multiprocessing crash and run the server directly
if __name__ == "__main__":
    port = int(os.environ.get("PORT", 8000))
    uvicorn.run("app:app", host="0.0.0.0", port=port, reload=False)