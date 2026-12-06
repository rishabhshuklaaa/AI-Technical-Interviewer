import uvicorn
import os
import io
import json
import tempfile
import re
from fastapi import FastAPI, HTTPException, UploadFile, File, Header
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from dotenv import load_dotenv
from typing import Optional

# AI Model Libraries
import ollama
from groq import Groq
import whisper
from pydub import AudioSegment

load_dotenv()

# Configuration
AI_SERVICE_PORT = int(os.getenv("AI_SERVICE_PORT", 8000))
OLLAMA_MODEL_NAME = os.getenv("OLLAMA_MODEL_NAME", "phi3")
GROQ_MODEL_NAME = os.getenv("GROQ_MODEL_NAME", "openai/gpt-oss-20b")
GROQ_API_KEY = os.getenv("GROQ_API_KEY")
ENVIRONMENT = os.getenv("ENVIRONMENT", "production")
INTERNAL_API_KEY = os.getenv("INTERNAL_API_KEY")

app = FastAPI(title="AI Interviewer Microservice", version="1.0")

# CORS Setup
frontend_url = os.getenv("FRONTEND_URL", "http://localhost:5173")
backend_url = os.getenv("BACKEND_URL", "http://localhost:5000")
origins = [frontend_url, backend_url, "http://localhost:5173", "http://localhost:5000"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Global clients
groq_client = None
WHISPER_MODEL = None

if ENVIRONMENT == "production" and GROQ_API_KEY:
    groq_client = Groq(api_key=GROQ_API_KEY)

# Schemas
class QuestionResquest(BaseModel):
    department: str
    job_category: str
    job_role: str
    interviewer_designation: str
    interview_round: str
    difficulty: str
    count: int = 5

class QuestionResponse(BaseModel):
    questions: list[str]
    model_used: str

class EvaluationRequest(BaseModel):
    question: str
    question_type: str
    role: str
    level: str
    user_answer: Optional[str] = None
    user_code: Optional[str] = None

class EvaluationResponse(BaseModel):
    technicalScore: int
    confidenceScore: int
    aiFeedback: str
    idealAnswer: str

# --- HELPER: AI Response Switch ---
def require_internal_key(x_internal_key: Optional[str]):
    if not INTERNAL_API_KEY or x_internal_key != INTERNAL_API_KEY:
        raise HTTPException(status_code=401, detail="Not authorized")

def get_ai_response(system_prompt: str, user_prompt: str, json_mode: bool = False):
    if ENVIRONMENT == "production" and groq_client:
        response_format = {"type": "json_object"} if json_mode else None
        completion = groq_client.chat.completions.create(
            messages=[{"role": "system", "content": system_prompt}, {"role": "user", "content": user_prompt}],
            model=GROQ_MODEL_NAME,
            response_format=response_format,
            temperature=0.1 if json_mode else 0.6
        )
        return completion.choices[0].message.content
    else:
        format_type = "json" if json_mode else ""
        response = ollama.generate(
            model=OLLAMA_MODEL_NAME, prompt=user_prompt, system=system_prompt,
            format=format_type, options={"temperature": 0.1 if json_mode else 0.6}
        )
        return response['response']

@app.get("/")
def root():
    model = GROQ_MODEL_NAME if ENVIRONMENT == "production" else OLLAMA_MODEL_NAME
    return {"message": "Hello from AI Interviewer!", "env": ENVIRONMENT, "model": model}

@app.post("/generate-questions", response_model=QuestionResponse)
def generate_questions(request: QuestionResquest, x_internal_key: Optional[str] = Header(default=None)):
    require_internal_key(x_internal_key)
    if request.count < 1 or request.count > 15:
        raise HTTPException(status_code=400, detail="count must be between 1 and 15")
    try:
        instruction = (
            "Questions must be concise, clear, and short enough to speak aloud in an interview. "
            "For coding, DSA, or system design topics, describe the problem verbally; assume there is no editor, "
            "and ask the candidate to explain their approach aloud."
        )

        system_prompt = (
            f"You are a professional {request.interviewer_designation} conducting a {request.interview_round}. "
            "Task: Generate interview questions. No conversational text or numbering. "
            f"Crucial: {instruction} Difficulty: {request.difficulty}. "
            "Output exactly one question per line, with no preamble. "
        )
        user_prompt = (f"Generate exactly {request.count} unique questions for a {request.job_role} candidate in "
                       f"{request.job_category}, department {request.department}.")
        
        response_text = get_ai_response(system_prompt, user_prompt)
        questions = [q.strip() for q in response_text.strip().split('\n') if q.strip()]
        return QuestionResponse(questions=questions[:request.count], model_used=ENVIRONMENT)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/transcribe")
def transcribe_audio(file: UploadFile = File(...), x_internal_key: Optional[str] = Header(default=None)):
    require_internal_key(x_internal_key)
    try:
        audio_bytes = file.file.read()
        if ENVIRONMENT == "production" and groq_client:
            transcription = groq_client.audio.transcriptions.create(
                file=("input.mp3", audio_bytes), model="whisper-large-v3"
            )
            return {"transcription": transcription.text.strip()}
        else:
            global WHISPER_MODEL
            if not WHISPER_MODEL: WHISPER_MODEL = whisper.load_model("tiny")
            with tempfile.NamedTemporaryFile(delete=False, suffix=".mp3") as tmp:
                AudioSegment.from_file(io.BytesIO(audio_bytes)).export(tmp.name, format="mp3")
                result = WHISPER_MODEL.transcribe(tmp.name)
                os.remove(tmp.name)
                return {"transcription": result["text"].strip()}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/evaluate", response_model=EvaluationResponse)
def evaluate(request: EvaluationRequest, x_internal_key: Optional[str] = Header(default=None)):
    require_internal_key(x_internal_key)
    try:
        if request.question_type == "oral":
            assessment_instruction = (
                "This is a conceptual oral question. Focus purely on candidate's verbal explanation. "
                "Ignore any code blocks. "
                "CRITICAL: If the transcript is empty, nonsense (e.g. 'blah blah'), score 0."
            )
        else:
            assessment_instruction = (
                "This is a coding challenge question. Evaluate the code logic and efficiency. "
                "CRITICAL: If the code is 'undefined', empty, or random characters, score 0."
            )

        system_prompt = (
            "You are a strict technical interviewer. Do NOT hallucinate positive reviews for bad input. "
            "RULE 1: If the answer is gibberish or irrelevant, return 'technicalScore':0 and 'confidenceScore':0. "
            "RULE 2: For 'idealAnswer', provide a clean Markdown string. "
            "LENGTH RULE: 'aiFeedback' must be under 30 words. 'idealAnswer' must be under 60 words. "
            f"Context: {assessment_instruction} "
            "Respond ONLY with a JSON object with keys: 'technicalScore', 'confidenceScore', 'aiFeedback', 'idealAnswer'."
        )
        
        user_prompt = (
            f"Role: {request.role}\nQuestion: {request.question}\nLevel: {request.level}\n"
            f"Verbal Answer: {request.user_answer or 'No verbal answer provided'}\n"
            f"Code Answer: {request.user_code or 'No code provided'}\n"
        )

        response_text = get_ai_response(system_prompt, user_prompt, json_mode=True)
        
        try:
            data = json.loads(response_text.strip())
        except:
            print(f"[METRIC] Fallback JSON parse triggered")
            fixed = re.sub(r'[\r\n\t]', ' ', response_text)
            data = json.loads(fixed)

        if 'idealAnswer' in data and not isinstance(data['idealAnswer'], str):
            data['idealAnswer'] = json.dumps(data['idealAnswer'])
            
        return EvaluationResponse(**data)
    except Exception as e:
        return EvaluationResponse(technicalScore=0, confidenceScore=0, aiFeedback="Evaluation error", idealAnswer="N/A")

if __name__ == "__main__":
    port = int(os.environ.get("PORT", 8000)) 
    uvicorn.run("main:app", host="0.0.0.0", port=port)
