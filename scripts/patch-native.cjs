// Maakt de spraakherkenning op iPhone/iPad robuuster (draait na npm install / npm ci).
// Het origineel kan de app laten crashen als de microfoon snel na elkaar stopt en start:
// - een oude zoekopdracht stopte de NIEUWE audio-engine (self.audioEngine) bij een fout;
// - installTap op een ingang zonder geldig formaat (microfoon nog niet klaar) is een harde crash;
// - stop() haalde de tap niet weg, waarna een nieuwe installTap crasht.
const fs = require('fs');
const path = require('path');
const f = path.join(__dirname, '..', 'node_modules', '@capacitor-community', 'speech-recognition', 'ios', 'Sources', 'SpeechRecognitionPlugin', 'SpeechRecognition.swift');
let file = f;
if (!fs.existsSync(file)) {
  const dir = path.dirname(path.dirname(f));
  const hit = fs.existsSync(dir) && fs.readdirSync(dir, { recursive: true }).find((x) => String(x).endsWith('SpeechRecognition.swift'));
  if (!hit) { console.log('patch-native: spraakplugin niet gevonden, niets te doen'); process.exit(0); }
  file = path.join(dir, String(hit));
}
let s = fs.readFileSync(file, 'utf8');
if (s.includes('// AYB-patch')) { console.log('patch-native: al gedaan'); process.exit(0); }
const rep = (a, b, all = false) => {
  if (!s.includes(a)) throw new Error('patch-native: tekst niet gevonden: ' + a.slice(0, 60));
  s = all ? s.split(a).join(b) : s.replace(a, b);
};
// 1. elke zoekopdracht werkt met zijn eigen engine
rep('            self.recognitionRequest = SFSpeechAudioBufferRecognitionRequest()',
    '            let engine: AVAudioEngine = self.audioEngine! // AYB-patch\n            self.recognitionRequest = SFSpeechAudioBufferRecognitionRequest()');
rep('                        self.audioEngine!.stop()\n                        self.audioEngine?.inputNode.removeTap(onBus: 0)',
    '                        engine.stop()\n                        engine.inputNode.removeTap(onBus: 0)');
rep('                    self.audioEngine!.stop()\n                    self.audioEngine?.inputNode.removeTap(onBus: 0)',
    '                    engine.stop()\n                    engine.inputNode.removeTap(onBus: 0)');
// 2. geen tap op een ingang zonder geldig formaat, en nooit twee taps
rep('            inputNode.installTap(onBus: 0',
    '            if format.sampleRate <= 0 || format.channelCount == 0 {\n                self.recognitionTask?.cancel()\n                self.recognitionTask = nil\n                self.recognitionRequest = nil\n                call.reject("Microphone not ready")\n                return\n            }\n            inputNode.removeTap(onBus: 0)\n            inputNode.installTap(onBus: 0');
// 3. stop haalt ook de tap weg
rep('                engine.stop()\n                self.recognitionRequest?.endAudio()',
    '                engine.stop()\n                engine.inputNode.removeTap(onBus: 0)\n                self.recognitionRequest?.endAudio()');
fs.writeFileSync(file, s);
console.log('patch-native: spraakherkenning iOS gepatcht');
