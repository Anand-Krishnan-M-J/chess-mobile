package com.wizchess.bridge

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.uimanager.ViewManager

class WizSpeechPackage : ReactPackage {
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
    listOf(WizSpeech(context))
  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}

class WizSpeech(private val context: ReactApplicationContext) :
  ReactContextBaseJavaModule(context), LifecycleEventListener {
  private var active: SpeechRecognizer? = null
  private var session = ""
  init { context.addLifecycleEventListener(this) }
  override fun getName() = "WizSpeech"

  private fun send(type: String, text: String = "", complete: Boolean = false) {
    val payload = Arguments.createMap()
    payload.putString("type", type)
    payload.putString("id", session)
    payload.putString("text", text)
    payload.putBoolean("isFinal", complete)
    context.emitDeviceEvent("WizVoice", payload)
  }

  private fun release() {
    val current = active
    active = null
    current?.destroy()
  }

  @ReactMethod
  fun start(id: String, language: String) {
    UiThreadUtil.runOnUiThread {
      release()
      session = id
      if (context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
        send("VOICE_ERROR", "not-allowed")
        return@runOnUiThread
      }
      if (!SpeechRecognizer.isRecognitionAvailable(context)) {
        send("VOICE_ERROR", "service-not-allowed")
        return@runOnUiThread
      }
      try {
        val engine = SpeechRecognizer.createSpeechRecognizer(context)
        active = engine
        engine.setRecognitionListener(object : RecognitionListener {
          override fun onReadyForSpeech(params: Bundle?) {
            if (engine === active) send("VOICE_READY")
          }
          private fun result(data: Bundle?, complete: Boolean) {
            if (engine !== active) return
            val text = data?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
            if (!text.isNullOrBlank()) send("VOICE_RESULT", text, complete)
            else if (complete) send("VOICE_ERROR", "no-speech")
            if (complete) release()
          }
          override fun onPartialResults(data: Bundle?) = result(data, false)
          override fun onResults(data: Bundle?) = result(data, true)
          override fun onError(code: Int) {
            if (engine !== active) return
            send("VOICE_ERROR", when (code) {
              3 -> "audio-capture"
              6, 7 -> "no-speech"
              9 -> "not-allowed"
              1, 2, 4 -> "network"
              else -> "aborted"
            })
            release()
          }
          override fun onBeginningOfSpeech() {}
          override fun onEndOfSpeech() {}
          override fun onRmsChanged(rms: Float) {}
          override fun onBufferReceived(buffer: ByteArray?) {}
          override fun onEvent(type: Int, params: Bundle?) {}
        })
        engine.startListening(Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
          putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
          putExtra(RecognizerIntent.EXTRA_LANGUAGE, language)
          putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
        })
      } catch (_: RuntimeException) {
        release()
        send("VOICE_ERROR", "audio-capture")
      }
    }
  }

  @ReactMethod
  fun stop(abort: Boolean) {
    UiThreadUtil.runOnUiThread { if (abort) release() else active?.stopListening() }
  }
  override fun onHostResume() {}
  override fun onHostPause() {
    if (active != null) send("VOICE_ERROR", "aborted")
    release()
  }
  override fun onHostDestroy() = release()
  override fun invalidate() {
    context.removeLifecycleEventListener(this)
    stop(true)
    super.invalidate()
  }
}
