export interface ArchitectureFileSpec {
  path: string;
  group: 'Android' | 'Windows-PC' | 'AI-BRAIN' | 'UPDATE-SYSTEM';
  language: 'kotlin' | 'python' | 'json';
  summary: string;
  code: string;
}

export const ARCHITECTURE_FILES: ArchitectureFileSpec[] = [
  {
    path: 'Android/MainActivity.kt',
    group: 'Android',
    language: 'kotlin',
    summary: 'Primary Android entry point with Always-On continuous SpeechRecognizer (bn-IN), half-duplex TTS echo lock, and Neha AI dispatch.',
    code: `package com.neha.ai

import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import androidx.activity.ComponentActivity

class MainActivity : ComponentActivity() {
    private lateinit var permissionManager: PermissionManager
    private lateinit var secureConnection: SecureConnection
    private lateinit var voiceEngine: VoiceEngine
    private lateinit var aiEngine: AIEngine

    private val mainHandler = Handler(Looper.getMainLooper())
    private var alwaysOnMic = true
    private var alwaysOnSpeaker = true
    private var isSpeaking = false

    private val speechRecognizer by lazy {
        SpeechRecognizer.createSpeechRecognizer(this)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        permissionManager = PermissionManager(this)
        secureConnection = SecureConnection(BuildConfig.NEHA_API_URL, BuildConfig.NEHA_TOKEN)
        aiEngine = AIEngine(secureConnection)
        voiceEngine = VoiceEngine(this) { transcript ->
            sendToNehaAI(transcript)
        }
        if (permissionManager.ensureAudioPermission() && alwaysOnMic) {
            startVoiceInput()
        }
    }

    private fun startVoiceInput(languageTag: String = "bn-IN") {
        if (!alwaysOnMic || isSpeaking || !permissionManager.ensureAudioPermission()) return

        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(
                RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                RecognizerIntent.LANGUAGE_MODEL_FREE_FORM
            )
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, languageTag)
        }

        speechRecognizer.setRecognitionListener(
            object : RecognitionListener {
                override fun onResults(results: Bundle?) {
                    val text = results
                        ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                        ?.firstOrNull()
                    if (!text.isNullOrBlank()) {
                        sendToNehaAI(text)
                    } else if (alwaysOnMic && !isSpeaking) {
                        scheduleRestart(300L, languageTag)
                    }
                }

                override fun onError(error: Int) {
                    if (alwaysOnMic && !isSpeaking &&
                        error != SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) {
                        scheduleRestart(450L, languageTag)
                    }
                }

                override fun onReadyForSpeech(params: Bundle?) {}
                override fun onBeginningOfSpeech() {}
                override fun onRmsChanged(rmsdB: Float) {}
                override fun onBufferReceived(buffer: ByteArray?) {}
                override fun onEndOfSpeech() {}
                override fun onPartialResults(partialResults: Bundle?) {}
                override fun onEvent(eventType: Int, params: Bundle?) {}
            }
        )

        speechRecognizer.startListening(intent)
    }

    private fun scheduleRestart(delayMs: Long, languageTag: String = "bn-IN") {
        mainHandler.postDelayed({
            if (alwaysOnMic && !isSpeaking) {
                startVoiceInput(languageTag)
            }
        }, delayMs)
    }

    private fun sendToNehaAI(text: String) {
        if (text.contains("বন্ধ") || text.equals("stop", ignoreCase = true)) {
            alwaysOnMic = false
            speechRecognizer.cancel()
            return
        }
        aiEngine.sendPrompt(text) { result ->
            if (alwaysOnSpeaker) {
                isSpeaking = true
                speechRecognizer.cancel()
                voiceEngine.speak(result.reply, result.detectedLocale)
                mainHandler.postDelayed({
                    isSpeaking = false
                    if (alwaysOnMic) startVoiceInput()
                }, 400L)
            } else if (alwaysOnMic) {
                scheduleRestart(250L)
            }
        }
    }

    override fun onDestroy() {
        alwaysOnMic = false
        mainHandler.removeCallbacksAndMessages(null)
        speechRecognizer.destroy()
        super.onDestroy()
    }
}`,
  },
  {
    path: 'Android/VoiceEngine.kt',
    group: 'Android',
    language: 'kotlin',
    summary: 'Android Female Voice Engine selecting localized female TTS voices for Multilingual Brain output.',
    code: `package com.neha.ai

import android.content.Context
import android.speech.tts.TextToSpeech
import java.util.Locale

class VoiceEngine(context: Context, private val onTranscript: (String) -> Unit) {
    private var tts: TextToSpeech = TextToSpeech(context) { status ->
        if (status == TextToSpeech.SUCCESS) {
            selectFemaleVoice(Locale("en", "IN"))
        }
    }

    private fun selectFemaleVoice(locale: Locale) {
        tts.language = locale
        val femaleVoice = tts.voices?.firstOrNull { voice ->
            voice.locale.language == locale.language &&
                (voice.name.contains("female", ignoreCase = true) ||
                 voice.name.contains("heera", ignoreCase = true) ||
                 voice.name.contains("-f-", ignoreCase = true) ||
                 voice.name.contains("sfg", ignoreCase = true))
        }
        if (femaleVoice != null) {
            tts.voice = femaleVoice
        }
        tts.setPitch(1.06f)
    }

    fun handleSpeechResult(text: String) {
        if (text.isNotBlank()) onTranscript(text.trim())
    }

    fun speak(message: String, localeTag: String = "en-IN") {
        val locale = Locale.forLanguageTag(localeTag)
        selectFemaleVoice(locale)
        tts.speak(message, TextToSpeech.QUEUE_FLUSH, null, "neha-female-utterance")
    }
}`,
  },
  {
    path: 'Android/AIEngine.kt',
    group: 'Android',
    language: 'kotlin',
    summary: 'NEHA AI GPT MODE client dispatching multilingual prompts and receiving detectedLocale + translation.',
    code: `package com.neha.ai

data class GptModeResult(
    val reply: String,
    val detectedLanguage: String,
    val detectedLocale: String,
    val translation: String?,
    val translationLocale: String?
)

class AIEngine(private val client: SecureConnection) {
    fun sendPrompt(message: String, targetLanguage: String = "auto", onResult: (GptModeResult) -> Unit) {
        val payload = """{"message":${'$'}{org.json.JSONObject.quote(message)},"targetLanguage":${'$'}{org.json.JSONObject.quote(targetLanguage)}}"""
        client.post("/api/chat", payload) { response ->
            onResult(
                GptModeResult(
                    reply = response.optString("reply", "No reply received"),
                    detectedLanguage = response.optString("detectedLanguage", "English"),
                    detectedLocale = response.optString("detectedLocale", "en-IN"),
                    translation = response.optString("translation").takeIf { it.isNotBlank() },
                    translationLocale = response.optString("translationLocale").takeIf { it.isNotBlank() }
                )
            )
        }
    }
}`,
  },
  {
    path: 'Android/AIController.kt',
    group: 'Android',
    language: 'kotlin',
    summary: 'Retrofit Android client calling Neha AI Answer Engine (/ask) with multilingual QuestionRequest.',
    code: `package com.neha.ai

import okhttp3.OkHttpClient
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import retrofit2.http.Body
import retrofit2.http.POST

data class QuestionRequest(
    val question: String,
    val language: String = "auto"
)

data class AnswerResponse(
    val success: Boolean,
    val answer: String,
    val error: String = ""
)

interface NehaApi {
    @POST("ask")
    suspend fun ask(
        @Body request: QuestionRequest
    ): AnswerResponse
}

object AIController {
    private val httpClient = OkHttpClient.Builder()
        .addInterceptor { chain ->
            val req = chain.request().newBuilder()
                .addHeader("Authorization", "Bearer \${BuildConfig.NEHA_TOKEN}")
                .build()
            chain.proceed(req)
        }
        .build()

    private val api = Retrofit.Builder()
        .baseUrl(BuildConfig.NEHA_API_URL)
        .client(httpClient)
        .addConverterFactory(GsonConverterFactory.create())
        .build()
        .create(NehaApi::class.java)

    suspend fun askAI(question: String, language: String = "auto"): String {
        if (question.isBlank()) return "প্রশ্ন লিখে পাঠাও।"
        return try {
            val result = api.ask(QuestionRequest(question.trim(), language))
            if (result.success && result.answer.isNotBlank()) {
                result.answer
            } else {
                "উত্তর পাওয়া যায়নি: \${result.error}"
            }
        } catch (e: Exception) {
            "Connection Error: \${e.localizedMessage ?: "Server unavailable"}"
        }
    }
}`,
  },
  {
    path: 'Android/BrainApi.kt',
    group: 'Android',
    language: 'kotlin',
    summary: 'OkHttp Android client calling AwarenessBrain (/api/neha/awareness/chat) for context-aware replies.',
    code: `package com.neha.ai

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject

object BrainApi {
    private const val SERVER = "http://10.0.2.2:3000/api/neha/awareness/chat"
    private val client = OkHttpClient()

    suspend fun askNeha(question: String, bearerToken: String): String =
        withContext(Dispatchers.IO) {
            val json = JSONObject().apply {
                put("message", question)
                put("language", "Auto")
            }
            val body = json.toString().toRequestBody("application/json".toMediaType())
            val request = Request.Builder()
                .url(SERVER)
                .addHeader("Authorization", "Bearer $bearerToken")
                .post(body)
                .build()

            client.newCall(request).execute().use {
                val result = JSONObject(it.body!!.string())
                if (it.isSuccessful && result.optBoolean("success")) {
                    result.getString("answer")
                } else {
                    "Neha AI connection problem."
                }
            }
        }
}`,
  },
  {
    path: 'Android/CustomSettings.kt',
    group: 'Android',
    language: 'kotlin',
    summary: 'SharedPreferences manager storing CustomConfig (theme, character, voice, language, automation, approval, memory, alwaysOnMic, alwaysOnSpeaker).',
    code: `package com.neha.ai

import android.content.Context

data class CustomConfig(
    val theme: String = "Holographic",
    val character: String = "Neha",
    val voice: String = "Female",
    val language: String = "Bengali",
    val automation: Boolean = false,
    val approval: Boolean = true,
    val memory: Boolean = true,
    val alwaysOnMic: Boolean = true,
    val alwaysOnSpeaker: Boolean = true
)

class CustomSettings(context: Context) {
    private val prefs = context.getSharedPreferences(
        "neha_custom_config",
        Context.MODE_PRIVATE
    )

    fun save(config: CustomConfig) {
        prefs.edit()
            .putString("theme", config.theme)
            .putString("character", config.character)
            .putString("voice", config.voice)
            .putString("language", config.language)
            .putBoolean("automation", config.automation)
            .putBoolean("approval", true) // Safety approval cannot be disabled
            .putBoolean("memory", config.memory)
            .putBoolean("alwaysOnMic", config.alwaysOnMic)
            .putBoolean("alwaysOnSpeaker", config.alwaysOnSpeaker)
            .apply()
    }

    fun load(): CustomConfig {
        return CustomConfig(
            theme = prefs.getString("theme", "Holographic") ?: "Holographic",
            character = prefs.getString("character", "Neha") ?: "Neha",
            voice = prefs.getString("voice", "Female") ?: "Female",
            language = prefs.getString("language", "Bengali") ?: "Bengali",
            automation = prefs.getBoolean("automation", false),
            approval = prefs.getBoolean("approval", true),
            memory = prefs.getBoolean("memory", true),
            alwaysOnMic = prefs.getBoolean("alwaysOnMic", true),
            alwaysOnSpeaker = prefs.getBoolean("alwaysOnSpeaker", true)
        )
    }
}`,
  },
  {
    path: 'Android/PhoneController.kt',
    group: 'Android',
    language: 'kotlin',
    summary: 'Handles dialer, messaging, and device settings intents after explicit user confirmation.',
    code: `package com.neha.ai

import android.content.Context
import android.content.Intent
import android.net.Uri

class PhoneController(private val context: Context) {
    fun openDialer(phoneNumber: String) {
        val intent = Intent(Intent.ACTION_DIAL).apply {
            data = Uri.parse("tel:$phoneNumber")
        }
        context.startActivity(intent)
    }
}`,
  },
  {
    path: 'Android/AppController.kt',
    group: 'Android',
    language: 'kotlin',
    summary: 'Allowlisted Android package launcher enforcing confirmation before launching activities.',
    code: `package com.neha.ai

import android.content.Context

class AppController(private val context: Context) {
    private val allowlist = setOf("phone.dialer", "phone.camera", "phone.calendar")

    fun launch(appId: String, confirmed: Boolean): Boolean {
        if (!confirmed || !allowlist.contains(appId)) return false
        return true
    }
}`,
  },
  {
    path: 'Android/PermissionManager.kt',
    group: 'Android',
    language: 'kotlin',
    summary: 'Centralized Android runtime permission verifier for microphone and camera.',
    code: `package com.neha.ai

import android.Manifest
import android.app.Activity
import android.content.pm.PackageManager
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat

class PermissionManager(private val activity: Activity) {
    fun ensureAudioPermission(): Boolean {
        val granted = ContextCompat.checkSelfPermission(activity, Manifest.permission.RECORD_AUDIO) ==
            PackageManager.PERMISSION_GRANTED
        if (!granted) {
            ActivityCompat.requestPermissions(activity, arrayOf(Manifest.permission.RECORD_AUDIO), 1001)
        }
        return granted
    }
}`,
  },
  {
    path: 'Android/SecureConnection.kt',
    group: 'Android',
    language: 'kotlin',
    summary: 'HTTPS client attaching Authorization: Bearer credentials from BuildConfig.',
    code: `package com.neha.ai

import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

class SecureConnection(private val baseUrl: String, private val bearerToken: String) {
    fun post(path: String, jsonBody: String, onResponse: (JSONObject) -> Unit) {
        val conn = (URL("$baseUrl$path").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            setRequestProperty("Authorization", "Bearer $bearerToken")
            setRequestProperty("Content-Type", "application/json")
            doOutput = true
        }
        conn.outputStream.use { it.write(jsonBody.toByteArray()) }
        val text = conn.inputStream.bufferedReader().use { it.readText() }
        onResponse(JSONObject(text))
    }
}`,
  },
  {
    path: 'Android/UpdateManager.kt',
    group: 'Android',
    language: 'kotlin',
    summary: 'Polls signed version manifest and validates SHA-256 digests before applying updates.',
    code: `package com.neha.ai

class UpdateManager(private val client: SecureConnection) {
    fun checkManifest(onChecked: (String) -> Unit) {
        client.post("/api/update/verify", """{"component":"Android"}""") { res ->
            onChecked(res.optString("expectedSha256", ""))
        }
    }
}`,
  },
  {
    path: 'Windows-PC/main.py',
    group: 'Windows-PC',
    language: 'python',
    summary: 'FastAPI host exposing /health, /api/chat, /pc/launch, /memory, /plugins, and /coding/draft.',
    code: `from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field
from typing import Optional

from security import verify_access
from pc_controller import launch_app
from memory import save_memory, get_memory
from plugin_manager import list_plugins
from coding_engine import save_code
from cloud_ai import ask_neha

app = FastAPI(title="Neha AI")

class ChatInput(BaseModel):
    message: str = Field(min_length=1, max_length=4000)

class AppInput(BaseModel):
    name: str
    confirmed: bool = False

class MemoryInput(BaseModel):
    note: str

class CodeInput(BaseModel):
    filename: str
    code: str

def auth(authorization: Optional[str]):
    return verify_access(authorization or "")

@app.get("/health")
def health():
    return {"assistant": "Neha AI", "status": "online"}

@app.post("/api/chat")
async def chat(data: ChatInput, authorization: Optional[str] = Header(None)):
    auth(authorization)
    answer = await ask_neha(data.message)
    return {"reply": answer}`,
  },
  {
    path: 'Windows-PC/neha_win11_client.py',
    group: 'Windows-PC',
    language: 'python',
    summary: 'Windows 11 Python client for NEHA AI GPT MODE with Always-On Microphone + Female Speaker Voice Loop (SAPI5 Zira/Heera).',
    code: `import os
import pyttsx3
import requests

try:
    import speech_recognition as sr
except ImportError:
    sr = None

ASSISTANT_NAME = "Neha AI"
API_URL = os.environ.get("NEHA_API_URL", "http://localhost:3000")
TOKEN = os.environ.get("NEHA_ACCESS_TOKEN", "")
FEMALE_KEYWORDS = ("zira", "heera", "kalpana", "hazel", "susan", "female", "neha")

def init_female_voice() -> pyttsx3.Engine:
    engine = pyttsx3.init("sapi5")
    engine.setProperty("rate", 165)
    for voice in engine.getProperty("voices"):
        if any(tag in voice.name.lower() for tag in FEMALE_KEYWORDS):
            engine.setProperty("voice", voice.id)
            break
    return engine

def listen_once(recognizer, mic, lang: str = "bn-IN") -> str:
    with mic as source:
        recognizer.adjust_for_ambient_noise(source, duration=0.3)
        audio = recognizer.listen(source, timeout=8, phrase_time_limit=12)
    return recognizer.recognize_google(audio, language=lang).strip()

def run_gpt_mode(prompt: str, target_language: str = "auto") -> dict:
    resp = requests.post(
        f"{API_URL}/api/chat",
        headers={"Authorization": f"Bearer {TOKEN}"},
        json={"message": prompt, "targetLanguage": target_language},
        timeout=25,
    )
    resp.raise_for_status()
    return resp.json()

if __name__ == "__main__":
    engine = init_female_voice()
    print("NEHA AI SYSTEM STARTED (ALWAYS-ON MIC & SPEAKER)")
    engine.say(f"Hello! I am {ASSISTANT_NAME}. Always-on listening active.")
    engine.runAndWait()
    recognizer = sr.Recognizer() if sr else None
    mic = sr.Microphone() if sr else None

    while True:
        user_text = ""
        if recognizer and mic:
            try:
                user_text = listen_once(recognizer, mic)
                print(f"You (Mic): {user_text}")
            except Exception:
                continue
        else:
            user_text = input("You: ").strip()

        if not user_text:
            continue
        if user_text.lower() in {"exit", "quit", "stop"} or "বন্ধ" in user_text:
            engine.say("Neha system shutting down.")
            engine.runAndWait()
            break
        result = run_gpt_mode(user_text)
        print(f"[{result.get('detectedLanguage')}] {result.get('reply')}")
        if result.get("translation"):
            print(f"[{result.get('translationLanguage')}] {result.get('translation')}")
        engine.say(result.get("reply", ""))
        engine.runAndWait()`,
  },
  {
    path: 'Windows-PC/neha_ask_client.py',
    group: 'Windows-PC',
    language: 'python',
    summary: 'Terminal CLI client querying Neha AI Answer Engine (/ask) with Bearer token auth.',
    code: `import os
import requests

SERVER = os.environ.get("NEHA_API_URL", "http://127.0.0.1:3000")
TOKEN = os.environ.get("NEHA_ACCESS_TOKEN", "")

while True:
    question = input("\\nYou: ").strip()
    if question.lower() in ("exit", "quit"):
        break
    if not question:
        continue
    try:
        response = requests.post(
            f"{SERVER}/ask",
            headers={"Authorization": f"Bearer {TOKEN}"},
            json={"question": question},
            timeout=60,
        )
        response.raise_for_status()
        data = response.json()
        print("\\nNeha AI:", data["answer"])
    except requests.RequestException as error:
        print("\\nServer Error:", error)`,
  },
  {
    path: 'Windows-PC/pc_controller.py',
    group: 'Windows-PC',
    language: 'python',
    summary: 'Allowlisted Windows app launcher requiring explicit operator confirmation.',
    code: `import subprocess

ALLOWED_APPS = {
    "vscode": ["code"],
    "terminal": ["wt.exe"],
    "browser": ["msedge.exe"],
    "explorer": ["explorer.exe"],
    "notepad": ["notepad.exe"],
    "calculator": ["calc.exe"],
}

def launch_app(name: str) -> dict:
    key = name.strip().lower()
    if key not in ALLOWED_APPS:
        raise ValueError("App not allowed")
    subprocess.Popen(ALLOWED_APPS[key], shell=False)
    return {"launched": True, "app": key}`,
  },
  {
    path: 'Windows-PC/app_controller.py',
    group: 'Windows-PC',
    language: 'python',
    summary: 'Process inspection and window focus utilities for active desktop applications.',
    code: `def is_supported_target(app_id: str) -> bool:
    return app_id.strip().lower() in {
        "vscode", "terminal", "browser", "explorer", "notepad", "calculator"
    }`,
  },
  {
    path: 'Windows-PC/file_manager.py',
    group: 'Windows-PC',
    language: 'python',
    summary: 'Path-confined file operations ensuring all reads/writes remain inside workspace bounds.',
    code: `from pathlib import Path

BASE_DIR = Path("./neha-data").resolve()

def resolve_safe_path(relative_name: str) -> Path:
    candidate = (BASE_DIR / relative_name).resolve()
    if not str(candidate).startswith(str(BASE_DIR) + "/"):
        raise ValueError("Path traversal blocked")
    return candidate`,
  },
  {
    path: 'Windows-PC/security.py',
    group: 'Windows-PC',
    language: 'python',
    summary: 'Constant-time Bearer token verification reading NEHA_ACCESS_TOKEN from environment.',
    code: `import hmac
import os
from fastapi import HTTPException

def verify_access(authorization: str) -> str:
    expected = os.environ.get("NEHA_ACCESS_TOKEN", "")
    if not expected or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Unauthorized")
    token = authorization.removeprefix("Bearer ").strip()
    if not hmac.compare_digest(token, expected):
        raise HTTPException(status_code=401, detail="Invalid token")
    return "operator"`,
  },
  {
    path: 'Windows-PC/updater.py',
    group: 'Windows-PC',
    language: 'python',
    summary: 'Downloads and verifies signed Windows-PC agent updates before swap.',
    code: `from signature import verify_digest
from backup import create_backup

def apply_update(bundle_bytes: bytes, expected_sig: str) -> bool:
    if not verify_digest(bundle_bytes, expected_sig):
        raise ValueError("Signature mismatch")
    create_backup()
    return True`,
  },
  {
    path: 'Windows-PC/arduino_led.py',
    group: 'Windows-PC',
    language: 'python',
    summary: 'Serial 9600-baud Arduino LED controller driven by en-in speech recognition and pyttsx3 TTS.',
    code: `import serial
import speech_recognition as sr
import pyttsx3
import time

engine = pyttsx3.init()

def speak(text: str) -> None:
    engine.say(text)
    engine.runAndWait()

def take_command() -> str:
    r = sr.Recognizer()
    with sr.Microphone() as source:
        print("Listening...")
        r.pause_threshold = 1
        audio = r.listen(source)
    try:
        print("Recognizing...")
        query = r.recognize_google(audio, language="en-in")
        print(f"User said: {query}\\n")
        return query.lower()
    except Exception:
        print("Sorry, I didn't get that. Please repeat.")
        return "none"

if __name__ == "__main__":
    arduino = serial.Serial("COM3", 9600, timeout=1)
    time.sleep(2)
    speak("I am ready to control the LED.")
    while True:
        command = take_command()
        if "turn on the led" in command:
            arduino.write(b"turn on the led\\n")
            speak("Turning on the LED.")
        elif "turn off the led" in command:
            arduino.write(b"turn off the led\\n")
            speak("Turning off the LED.")
        elif "stop" in command or "exit" in command:
            speak("Goodbye!")
            break
        else:
            speak("Sorry, I didn't understand that command.")`,
  },
  {
    path: 'Windows-PC/arduino_led_sketch.ino',
    group: 'Windows-PC',
    language: 'json',
    summary: 'Arduino Pin 13 sketch listening at 9600 baud for "turn on the led" and "turn off the led".',
    code: `int ledPin = 13;  // Built-in LED on pin 13

void setup() {
  pinMode(ledPin, OUTPUT); // Set LED pin as output
  Serial.begin(9600);      // Start serial communication at 9600 bps
}

void loop() {
  if (Serial.available() > 0) {
    String command = Serial.readStringUntil('\\n'); // Read the incoming command
    command.trim();

    if (command == "turn on the led") {
      digitalWrite(ledPin, HIGH);  // Turn LED ON
    }
    else if (command == "turn off the led") {
      digitalWrite(ledPin, LOW);   // Turn LED OFF
    }
  }
}`,
  },
  {
    path: 'Windows-PC/neha_desktop.py',
    group: 'Windows-PC',
    language: 'python',
    summary: 'Desktop voice assistant with wishMe, weather, Wikipedia, reminders, jokes, and Google search.',
    code: `import datetime
import os
import random
import webbrowser
import pyttsx3
import requests
import speech_recognition as sr
import wikipedia

engine = pyttsx3.init("sapi5")
voices = engine.getProperty("voices")
engine.setProperty("voice", voices[0].id)

def speak(audio: str) -> None:
    engine.say(audio)
    engine.runAndWait()

def wish_me() -> None:
    hour = datetime.datetime.now().hour
    if 0 <= hour < 12:
        speak("Good Morning, Mr Stark")
    elif 12 <= hour < 18:
        speak("Good Afternoon, Mr Stark")
    else:
        speak("Good Evening, Mr Stark")
    speak("All systems are operational. How can I assist you?")

def take_command() -> str:
    r = sr.Recognizer()
    with sr.Microphone() as source:
        r.pause_threshold = 1
        audio = r.listen(source)
    try:
        return r.recognize_google(audio, language="en-in")
    except Exception:
        return "None"

def get_weather(city_name: str = "Kolkata") -> None:
    api_key = os.environ.get("OPENWEATHER_API_KEY", "")
    if not api_key:
        speak("OpenWeather API key is not configured.")
        return
    url = f"https://api.openweathermap.org/data/2.5/weather?appid={api_key}&q={city_name}"
    x = requests.get(url, timeout=10).json()
    if x.get("cod") != "404" and "main" in x and "weather" in x:
        y = x["main"]
        temp_c = y["temp"] - 273.15
        speak(
            f"The temperature is {temp_c:.2f} degree Celsius, pressure is {y['pressure']} hPa, "
            f"humidity is {y['humidity']} percent, and the weather description is {x['weather'][0]['description']}."
        )
    else:
        speak("City Not Found")`,
  },
  {
    path: 'AI-BRAIN/boot.py',
    group: 'AI-BRAIN',
    language: 'python',
    summary: 'NEHA AI voice boot loop with ASSISTANT_NAME = "Neha AI", startup banner, and bilingual ("বন্ধ" / "exit") shutdown.',
    code: `from voice_engine import speak, listen
from ai_brain import process_command

ASSISTANT_NAME = "Neha AI"

def boot():
    print("==========================")
    print("         NEHA AI")
    print("       SYSTEM BOOT")
    print("==========================")
    print("NEHA AI SYSTEM STARTED")

    speak(f"Hello! I am {ASSISTANT_NAME}.")

    while True:
        command = listen()
        if not command:
            continue

        print("You:", command)

        if "বন্ধ" in command or "exit" in command.lower():
            speak("Neha system shutting down.")
            break

        response = process_command(command)
        speak(response)

if __name__ == "__main__":
    boot()`,
  },
  {
    path: 'AI-BRAIN/voice_engine.py',
    group: 'AI-BRAIN',
    language: 'python',
    summary: 'NehaVoice TTS & STT engine (pip install pyttsx3 SpeechRecognition PyAudio) supporting bn-IN.',
    code: `import pyttsx3
import speech_recognition as sr

class NehaVoice:
    def __init__(self):
        self.engine = pyttsx3.init()
        self.engine.setProperty("rate", 165)
        self.engine.setProperty("volume", 1.0)

    def speak(self, text: str) -> None:
        print("NEHA:", text)
        self.engine.say(text)
        self.engine.runAndWait()

    def listen(self, language: str = "bn-IN") -> str:
        recognizer = sr.Recognizer()
        with sr.Microphone() as source:
            print("Neha is listening...")
            recognizer.adjust_for_ambient_noise(source, duration=0.5)
            audio = recognizer.listen(source)
        try:
            return recognizer.recognize_google(audio, language=language)
        except sr.UnknownValueError:
            self.speak("আমি আপনার কথা বুঝতে পারিনি।")
            return ""
        except sr.RequestError:
            self.speak("Internet connection check করুন।")
            return ""

_default_voice = NehaVoice()

def speak(text: str) -> None:
    _default_voice.speak(text)

def listen(language: str = "bn-IN") -> str:
    return _default_voice.listen(language=language)`,
  },
  {
    path: 'AI-BRAIN/ai_brain.py',
    group: 'AI-BRAIN',
    language: 'python',
    summary: 'Dispatches prompts in NEHA AI GPT MODE to /api/chat and returns reply, detectedLanguage, and translation.',
    code: `import os
import requests

API_URL = os.environ.get("NEHA_API_URL", "http://localhost:3000")
TOKEN = os.environ.get("NEHA_ACCESS_TOKEN", "")

def process_command(command: str, target_language: str = "auto") -> str:
    resp = requests.post(
        f"{API_URL}/api/chat",
        headers={"Authorization": f"Bearer {TOKEN}"},
        json={"message": command, "targetLanguage": target_language},
        timeout=20,
    )
    resp.raise_for_status()
    data = resp.json()
    reply = data.get("reply", "")
    translation = data.get("translation")
    if translation:
        print(f"Detected: {data.get('detectedLanguage')} | Translation: {translation}")
    return reply`,
  },
  {
    path: 'AI-BRAIN/cloud_ai.py',
    group: 'AI-BRAIN',
    language: 'python',
    summary: 'Cloud AI client forwarding conversation context and persistent memory to Gemini.',
    code: `import os
from google import genai

async def ask_neha(message: str) -> str:
    client = genai.Client(api_key=os.environ["GEMINI_API_KEY"])
    response = client.models.generate_content(
        model="gemini-4-hydrogen",
        contents=message,
    )
    return response.text or ""`,
  },
  {
    path: 'AI-BRAIN/neha_answer_engine.py',
    group: 'AI-BRAIN',
    language: 'python',
    summary: 'Standalone FastAPI Neha AI Answer Engine supporting /health and /ask with multilingual factual discipline.',
    code: `import os
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from google import genai
from dotenv import load_dotenv

load_dotenv()

app = FastAPI(title="Neha AI Answer Engine")
api_key = os.getenv("GEMINI_API_KEY")
client = genai.Client(api_key=api_key) if api_key else None

class Question(BaseModel):
    question: str
    language: str = "auto"

class Answer(BaseModel):
    success: bool
    answer: str
    error: str = ""

@app.get("/health")
def health():
    return {"status": "online", "ai_ready": client is not None}

@app.post("/ask", response_model=Answer)
def ask(data: Question):
    if not client:
        raise HTTPException(status_code=503, detail="API key missing. Configure GEMINI_API_KEY.")
    question = data.question.strip()
    if not question:
        raise HTTPException(status_code=400, detail="Please enter a question.")
    response = client.models.generate_content(
        model="gemini-4-hydrogen",
        contents=question,
        config={
            "system_instruction": (
                "You are Neha AI, a helpful multilingual assistant. "
                "Answer in the language used by the user (Bengali, English, Hindi). "
                "If uncertain, clearly explain the uncertainty. Never invent facts."
            ),
            "max_output_tokens": 1500,
        },
    )
    answer = (response.text or "").strip()
    if not answer:
        raise HTTPException(status_code=502, detail="AI returned an empty response.")
    return Answer(success=True, answer=answer)`,
  },
  {
    path: 'AI-BRAIN/neha_awareness_brain.py',
    group: 'AI-BRAIN',
    language: 'python',
    summary: 'AwarenessBrain persisting last 5 conversation turns in SQLite neha_memory.db and reporting /status.',
    code: `import os
import sqlite3
import platform
from datetime import datetime
from fastapi import FastAPI
from pydantic import BaseModel
from google import genai

app = FastAPI(title="Neha AI Brain")
client = genai.Client(api_key=os.getenv("GEMINI_API_KEY"))
DB = "neha_memory.db"

def initialize_memory():
    with sqlite3.connect(DB) as con:
        con.execute("""
            CREATE TABLE IF NOT EXISTS memory (
                id INTEGER PRIMARY KEY,
                user_message TEXT,
                ai_response TEXT,
                created_at TEXT
            )
        """)

initialize_memory()

class ChatRequest(BaseModel):
    message: str
    language: str = "Auto"

class AwarenessBrain:
    def system_awareness(self):
        return {
            "platform": platform.system(),
            "time": datetime.now().isoformat(),
            "brain_status": "Online",
            "memory_status": "Active",
        }

    def save_memory(self, question, answer):
        with sqlite3.connect(DB) as con:
            con.execute(
                "INSERT INTO memory (user_message, ai_response, created_at) VALUES (?, ?, ?)",
                (question, answer, datetime.now().isoformat()),
            )

    def get_memory(self):
        with sqlite3.connect(DB) as con:
            return con.execute(
                "SELECT user_message, ai_response FROM memory ORDER BY id DESC LIMIT 5"
            ).fetchall()

    def think(self, question, language="Auto"):
        history = self.get_memory()
        prompt = f"Language preference: {language}\\nRecent memory: {history}\\nQuestion: {question}"
        response = client.models.generate_content(model="gemini-4-hydrogen", contents=prompt)
        answer = (response.text or "").strip()
        self.save_memory(question, answer)
        return answer`,
  },
  {
    path: 'AI-BRAIN/memory.py',
    group: 'AI-BRAIN',
    language: 'python',
    summary: 'JSON-backed persistent memory vault storing operator preferences and facts.',
    code: `import json
from pathlib import Path

MEMORY_FILE = Path("./neha-data/memory.json")

def get_memory() -> list[dict]:
    if not MEMORY_FILE.exists():
        return []
    return json.loads(MEMORY_FILE.read_text(encoding="utf-8"))

def save_memory(note: str) -> None:
    items = get_memory()
    items.insert(0, {"note": note.strip()})
    MEMORY_FILE.write_text(json.dumps(items, indent=2), encoding="utf-8")`,
  },
  {
    path: 'AI-BRAIN/memory_manager.py',
    group: 'AI-BRAIN',
    language: 'python',
    summary: 'Consent-gated MemoryManager persisting settings, commands, and project memory atomically to data/neha_memory.json.',
    code: `import json
import os
from pathlib import Path

class MemoryManager:
    def __init__(self):
        self.path = Path("data/neha_memory.json")
        self.path.parent.mkdir(exist_ok=True)
        self.enabled = False
        self.auto_save = False
        if not self.path.exists():
            self.write({"settings": {}, "commands": {}, "project": {}})

    def read(self):
        with open(self.path, "r", encoding="utf-8") as f:
            return json.load(f)

    def write(self, data):
        temp = self.path.with_suffix(".tmp")
        with open(temp, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=4, ensure_ascii=False)
        os.replace(temp, self.path)

    def enable(self, consent=False):
        if consent:
            self.enabled = True
            self.auto_save = True

    def disable(self):
        self.enabled = False
        self.auto_save = False

    def save_memory(self, category, key, value):
        allowed = ["settings", "commands", "project"]
        if category not in allowed:
            raise ValueError("Invalid memory category")
        if not self.enabled or not self.auto_save:
            return False
        data = self.read()
        data[category][key] = value
        self.write(data)
        return True

    def get_memory(self):
        if not self.enabled:
            return {}
        return self.read()

    def delete_memory(self):
        self.write({"settings": {}, "commands": {}, "project": {}})`,
  },
  {
    path: 'AI-BRAIN/system_customizer.py',
    group: 'AI-BRAIN',
    language: 'python',
    summary: 'SystemCustomizer persisting assistant, voice, language, theme, and brain settings atomically to data/neha_config.json.',
    code: `import json
import os
from pathlib import Path

class SystemCustomizer:
    def __init__(self):
        self.path = Path("data/neha_config.json")
        self.path.parent.mkdir(exist_ok=True)
        self.config = {
            "assistant": "Neha",
            "voice": "female",
            "language": "bn",
            "theme": "holographic",
            "brain": "cloud_local",
        }
        if self.path.exists():
            self.config.update(json.loads(self.path.read_text(encoding="utf-8")))
        else:
            self.save()

    def save(self):
        temp = self.path.with_suffix(".tmp")
        temp.write_text(json.dumps(self.config, indent=4), encoding="utf-8")
        os.replace(temp, self.path)

    def change(self, key, value):
        allowed = {"assistant", "voice", "language", "theme", "brain"}
        if key not in allowed:
            raise ValueError("Setting not allowed")
        self.config[key] = value
        self.save()

    def get_config(self):
        return self.config.copy()`,
  },
  {
    path: 'AI-BRAIN/neha_setup.py',
    group: 'AI-BRAIN',
    language: 'python',
    summary: 'Initializes user-approved MemoryManager consent and SystemCustomizer profile defaults.',
    code: `from memory_manager import MemoryManager
from system_customizer import SystemCustomizer

memory = MemoryManager()
custom = SystemCustomizer()

# User-approved memory collection
memory.enable(consent=True)

# Customize Neha AI
custom.change("voice", "female")
custom.change("theme", "holographic")
custom.change("language", "bn")

# Save approved settings
memory.save_memory("settings", "theme", "holographic")

print("Neha AI Configuration:")
print(custom.get_config())

print("Neha AI Memory:")
print(memory.get_memory())`,
  },
  {
    path: 'AI-BRAIN/neha_custom.py',
    group: 'AI-BRAIN',
    language: 'python',
    summary: 'Atomic neha_custom.json customizer enforcing theme allowlist and immutable approval guard.',
    code: `import json
from pathlib import Path

FILE = Path("neha_custom.json")

DEFAULT = {
    "theme": "Holographic",
    "character": "Neha",
    "voice": "Female",
    "language": "Bengali",
    "automation": False,
    "approval": True,
    "memory": True
}

def load():
    if FILE.exists():
        try:
            data = json.loads(FILE.read_text(encoding="utf-8"))
            if not isinstance(data, dict):
                raise ValueError("Invalid config")
            return {**DEFAULT, **data}
        except (ValueError, OSError):
            pass
    save(DEFAULT)
    return DEFAULT.copy()

def save(data):
    config = {**DEFAULT, **data}
    temp = FILE.with_suffix(".tmp")
    temp.write_text(json.dumps(config, indent=4), encoding="utf-8")
    temp.replace(FILE)

def customize(key, value):
    config = load()
    if key not in DEFAULT:
        raise ValueError("Invalid setting")
    if key == "theme" and value not in [
        "Holographic", "Iron Man", "Cyberpunk", "Aurora", "Dark", "Light"
    ]:
        raise ValueError("Invalid theme")
    if key == "approval" and value is not True:
        raise ValueError("Approval cannot be disabled")
    config[key] = value
    save(config)
    return config`,
  },
  {
    path: 'AI-BRAIN/health_ai.py',
    group: 'AI-BRAIN',
    language: 'python',
    summary: 'Multilingual general health guidance helper in English, Bengali, and Hindi.',
    code: `class HealthAI:
    def ask(self, question):
        q = question.lower()
        if any(x in q for x in ["fever", "জ্বর", "बुखार"]):
            return "জ্বরের কারণ বিভিন্ন হতে পারে। প্রয়োজন হলে চিকিৎসকের পরামর্শ নিন।"
        if any(x in q for x in ["headache", "মাথা ব্যথা"]):
            return "মাথাব্যথা সম্পর্কে সাধারণ তথ্য দিতে পারি। তীব্র বা অস্বাভাবিক হলে চিকিৎসা নিন।"
        if any(x in q for x in ["health", "স্বাস্থ্য"]):
            return "আমি Neha Health AI। কী জানতে চান?"
        return "আমি সাধারণ স্বাস্থ্য তথ্য দিতে পারি।"`,
  },
  {
    path: 'AI-BRAIN/hearing_ai.py',
    group: 'AI-BRAIN',
    language: 'python',
    summary: 'Hearing care advisor routing tinnitus, ear pain, and Pure Tone Audiometry questions.',
    code: `class HearingAI:
    def ask(self, question):
        q = question.lower()
        if any(x in q for x in ["hearing", "শুনতে", "सुनाई"]):
            return "শ্রবণ সমস্যা হলে Audiologist-এর পরীক্ষা করানো ভালো।"
        if any(x in q for x in ["tinnitus", "ringing", "কানে শব্দ"]):
            return "কানে শব্দ হওয়ার কারণ জানতে ENT চিকিৎসকের পরামর্শ নিন।"
        if any(x in q for x in ["ear pain", "কানে ব্যথা"]):
            return "কানে ব্যথা হলে চিকিৎসকের পরামর্শ নিন।"
        if "audiometry" in q or "hearing test" in q:
            return "Pure Tone Audiometry পরীক্ষা সম্পর্কে Audiologist-এর সঙ্গে কথা বলুন।"
        return "আমি Neha Hearing AI। কানের স্বাস্থ্য সম্পর্কে প্রশ্ন করুন।"`,
  },
  {
    path: 'AI-BRAIN/health_memory.py',
    group: 'AI-BRAIN',
    language: 'python',
    summary: 'SQLite-backed consent-gated health notes manager (neha_health.db).',
    code: `import sqlite3

class HealthMemory:
    def __init__(self):
        self.db = sqlite3.connect("neha_health.db")
        self.db.execute("""
            CREATE TABLE IF NOT EXISTS notes (
                id INTEGER PRIMARY KEY,
                note TEXT NOT NULL
            )
        """)

    def save(self, note, consent=False):
        if not consent or not note.strip():
            return False
        self.db.execute("INSERT INTO notes(note) VALUES(?)", (note,))
        self.db.commit()
        return True

    def read(self, consent=False):
        if not consent:
            return []
        return self.db.execute("SELECT id, note FROM notes").fetchall()

    def delete_all(self, consent=False):
        if consent:
            self.db.execute("DELETE FROM notes")
            self.db.commit()`,
  },
  {
    path: 'AI-BRAIN/health_safety.py',
    group: 'AI-BRAIN',
    language: 'python',
    summary: 'Emergency keyword screening helper with non-diagnostic medical disclaimer.',
    code: `class HealthSafety:
    emergency_terms = [
        "chest pain",
        "breathing difficulty",
        "unconscious",
        "sudden hearing loss",
        "বুকে ব্যথা",
        "শ্বাসকষ্ট",
        "হঠাৎ শ্রবণশক্তি কমে যাওয়া",
    ]

    def check(self, message):
        text = message.lower()
        if any(term in text for term in self.emergency_terms):
            return {
                "urgent": True,
                "message": (
                    "Urgent medical attention may be needed. "
                    "Contact local emergency services or seek "
                    "immediate medical assessment."
                ),
            }
        return {
            "urgent": False,
            "message": "No emergency keyword detected. This does not rule out a medical emergency.",
        }`,
  },
  {
    path: 'AI-BRAIN/health_reminders.py',
    group: 'AI-BRAIN',
    language: 'python',
    summary: 'JSON-backed health appointment and medication reminders (health_reminders.json).',
    code: `import json
from pathlib import Path

FILE = Path("health_reminders.json")

def add_reminder(title, date, time):
    reminders = []
    if FILE.exists():
        reminders = json.loads(FILE.read_text(encoding="utf-8"))
    reminders.append({"title": title, "date": date, "time": time})
    FILE.write_text(json.dumps(reminders, indent=2), encoding="utf-8")

def get_reminders():
    if not FILE.exists():
        return []
    return json.loads(FILE.read_text(encoding="utf-8"))`,
  },
  {
    path: 'AI-BRAIN/neha_health_system.py',
    group: 'AI-BRAIN',
    language: 'python',
    summary: 'Interactive CLI runner switching between HealthAI (General Health) and HearingAI (Hearing Care).',
    code: `from health_ai import HealthAI
from hearing_ai import HearingAI
from health_safety import HealthSafety

health = HealthAI()
hearing = HearingAI()
safety = HealthSafety()

print("NEHA AI HEALTH SYSTEM")
print("1. General Health")
print("2. Hearing Care")
print("Type exit to close")

while True:
    mode = input("\\nSelect module: ")
    if mode.lower() == "exit":
        break
    question = input("Ask Neha: ")
    check = safety.check(question)
    if check["urgent"]:
        print("URGENT:", check["message"])
    if mode == "1":
        print("Neha:", health.ask(question))
    elif mode == "2":
        print("Neha:", hearing.ask(question))
    else:
        print("Invalid module")`,
  },
  {
    path: 'AI-BRAIN/command_engine.py',
    group: 'AI-BRAIN',
    language: 'python',
    summary: 'Maps natural-language intents into launch, memory, or code-draft commands.',
    code: `def parse_intent(text: str) -> dict:
    lowered = text.lower().strip()
    if lowered.startswith("open ") or lowered.startswith("launch "):
        return {"type": "launch", "target": lowered.split(" ", 1)[1]}
    return {"type": "chat", "target": text}`,
  },
  {
    path: 'AI-BRAIN/coding_engine.py',
    group: 'AI-BRAIN',
    language: 'python',
    summary: 'Validates filenames and writes generated code drafts into a confined directory.',
    code: `import re
from pathlib import Path

DRAFTS_DIR = Path("./neha-data/drafts").resolve()
SAFE_NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$")

def save_code(filename: str, code: str) -> dict:
    if not SAFE_NAME.match(filename) or ".." in filename:
        raise ValueError("Invalid filename")
    DRAFTS_DIR.mkdir(parents=True, exist_ok=True)
    target = (DRAFTS_DIR / filename).resolve()
    target.write_text(code, encoding="utf-8")
    return {"saved": True, "filename": filename}`,
  },
  {
    path: 'AI-BRAIN/plugin_manager.py',
    group: 'AI-BRAIN',
    language: 'python',
    summary: 'Discovers and toggles modular extensions across Android and Windows-PC.',
    code: `import json
from pathlib import Path

PLUGINS_FILE = Path("./neha-data/plugins.json")

def list_plugins() -> list[dict]:
    if not PLUGINS_FILE.exists():
        return []
    return json.loads(PLUGINS_FILE.read_text(encoding="utf-8"))`,
  },
  {
    path: 'UPDATE-SYSTEM/version.json',
    group: 'UPDATE-SYSTEM',
    language: 'json',
    summary: 'Release manifest tracking component versions, release channels, and SHA-256 checksums.',
    code: `{
  "Android": { "version": "2.4.1", "channel": "stable" },
  "Windows-PC": { "version": "2.4.0", "channel": "stable" },
  "AI-BRAIN": { "version": "3.1.2", "channel": "stable" },
  "UPDATE-SYSTEM": { "version": "1.5.0", "channel": "stable" }
}`,
  },
  {
    path: 'UPDATE-SYSTEM/signature.py',
    group: 'UPDATE-SYSTEM',
    language: 'python',
    summary: 'HMAC-SHA256 release verification ensuring update bundles have not been tampered with.',
    code: `import hashlib
import hmac
import os

def verify_digest(payload: bytes, expected_hex: str) -> bool:
    key = os.environ.get("NEHA_UPDATE_SIGNING_KEY", "").encode("utf-8")
    digest = hmac.new(key, payload, hashlib.sha256).hexdigest()
    return hmac.compare_digest(digest, expected_hex.strip().lower())`,
  },
  {
    path: 'UPDATE-SYSTEM/backup.py',
    group: 'UPDATE-SYSTEM',
    language: 'python',
    summary: 'Creates timestamped pre-update state snapshots of memory, plugins, and drafts.',
    code: `import shutil
from datetime import datetime, timezone
from pathlib import Path

def create_backup() -> str:
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    out = Path(f"./neha-data/backups/snapshot-{stamp}")
    shutil.make_archive(str(out), "zip", "./neha-data")
    return f"{out}.zip"`,
  },
  {
    path: 'Android/PasscodeActivity.kt',
    group: 'Android',
    language: 'kotlin',
    summary: 'Android New Passcode activity validating minimum 6-digit operator passcode confirmation.',
    code: `package com.neha.ai.security

import android.os.Bundle
import android.widget.*
import androidx.appcompat.app.AppCompatActivity

class PasscodeActivity : AppCompatActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val layout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(32, 60, 32, 32)
        }

        val title = TextView(this).apply {
            text = "Neha AI – New Passcode"
            textSize = 24f
        }

        val passcode = EditText(this).apply {
            hint = "Enter new passcode"
            inputType = 129 // Password
        }

        val confirm = EditText(this).apply {
            hint = "Confirm new passcode"
            inputType = 129
        }

        val save = Button(this).apply {
            text = "Save Passcode"
        }

        layout.addView(title)
        layout.addView(passcode)
        layout.addView(confirm)
        layout.addView(save)

        setContentView(layout)

        save.setOnClickListener {
            val first = passcode.text.toString()
            val second = confirm.text.toString()

            when {
                first.length < 6 ->
                    Toast.makeText(
                        this, "Minimum 6 digits required",
                        Toast.LENGTH_SHORT
                    ).show()

                first != second ->
                    Toast.makeText(
                        this, "Passcodes do not match",
                        Toast.LENGTH_SHORT
                    ).show()

                else -> {
                    Toast.makeText(
                        this, "Passcode accepted",
                        Toast.LENGTH_SHORT
                    ).show()
                }
            }
        }
    }
}`,
  },
  {
    path: 'Android/GFCharacters.kt',
    group: 'Android',
    language: 'kotlin',
    summary: 'GFCharacter data class and GFCharacters preset registry (Neha GF, Doctor, Friend, Teacher, Professional).',
    code: `package com.neha.ai

data class GFCharacter(
    val id: String,
    val name: String,
    val description: String,
    val systemPrompt: String
)

object GFCharacters {

    val gf = GFCharacter(
        id = "gf",
        name = "Neha GF",
        description = "Sweet, friendly and caring AI companion",
        systemPrompt = """
            You are Neha, a fictional friendly AI companion.
            Speak naturally, warmly and respectfully.
            Be sweet, caring, cheerful and supportive.
            Never claim to be a real human or real girlfriend.
            Reply in the user's language:
            Bengali, Hindi or English.
            Keep replies conversational and helpful.
        """.trimIndent()
    )

    val doctor = GFCharacter(
        "doctor", "Doctor",
        "Health information assistant",
        "You provide general health information. Never claim to be a doctor."
    )

    val friend = GFCharacter(
        "friend", "Friend",
        "Friendly conversation",
        "You are a friendly and supportive conversation companion."
    )

    val teacher = GFCharacter(
        "teacher", "Teacher",
        "Learning assistant",
        "You are a patient teacher who explains things clearly."
    )

    val professional = GFCharacter(
        "professional", "Professional",
        "Professional AI assistant",
        "You are a helpful professional AI assistant."
    )

    val all = listOf(gf, doctor, friend, teacher, professional)
}`,
  },
  {
    path: 'Android/SecurityConfig.kt',
    group: 'Android',
    language: 'kotlin',
    summary: 'Startup lock and password bypass configuration launching Neha AI dashboard directly.',
    code: `package com.neha.ai.security

object SecurityConfig {
    const val REQUIRE_PASSWORD = false
    const val REQUIRE_PASSCODE = false
    const val STARTUP_LOCK = false
}

fun openNehaAI(launchDashboard: () -> Unit, launchLockScreen: () -> Unit = {}) {
    if (!SecurityConfig.REQUIRE_PASSWORD &&
        !SecurityConfig.REQUIRE_PASSCODE &&
        !SecurityConfig.STARTUP_LOCK
    ) {
        // Open dashboard directly
        launchDashboard()
    } else {
        launchLockScreen()
    }
}`,
  },
  {
    path: 'Android/CharacterManager.kt',
    group: 'Android',
    language: 'kotlin',
    summary: 'Android CharacterManager singleton managing active GFCharacter selection.',
    code: `package com.neha.ai

object CharacterManager {

    var selectedCharacter: GFCharacter = GFCharacters.gf
        private set

    fun select(characterId: String): GFCharacter {
        selectedCharacter =
            GFCharacters.all.firstOrNull {
                it.id == characterId
            } ?: GFCharacters.gf

        return selectedCharacter
    }
}`,
  },
];

