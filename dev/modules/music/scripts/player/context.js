/* Shared context for the universal player.
 *
 * The old player was one giant IIFE: every helper could see every variable.
 * The split keeps that visibility, but makes it explicit: all state lives on
 * this object, and all modules read/write it through P.
 */
export const P = {};

export function initContext(P) {
  // Derived from this module's URL: document.currentScript is null in modules.
  const MODULE_URL = import.meta.url;
  P.VENDOR_BASE = new URL("../../../../scripts/vendor/", MODULE_URL).href;
  P.SITE_ROOT = new URL("../../../../", MODULE_URL).href;


  P.STORAGE_STATE = "zqwy.player.state.v1";
  P.STORAGE_SETTINGS = "zqwy.player.settings.v1";
  P.STORAGE_ALBUM = "zqwy.player.album.v1";
  P.STORAGE_REMIX_PRESETS = "zqwy.player.remixPresets.v1";
  P.REMIX_PRESET_LIMIT = 24;
  P.REMIX_PRESET_NAME_MAX = 60;
  // A settings link carries compact JSON in ?player=<base64url>. Only the keys
  // listed below are accepted: playback position, queue and the current track
  // are intentionally personal and are never shared.
  P.SHARE_PARAM = "player";
  P.TIME_PARAM = "t";
  P.ENGINES = ["html5", "wavesurfer", "peaks", "howler", "waviz"];
  P.FORMATS = ["opus", "mp3", "wav", "flac"];
  // The form is mounted both in the full-screen panel and in the music sidebar;
  // a counter keeps aria-describedby ids unique across both copies.
  P.settingsFormUid = 0;
  // One short explanation per audio format, shown right under the picker.
  P.FORMAT_DESC_KEYS = {
    opus: "formatDescOpus", mp3: "formatDescMp3",
    wav: "formatDescWav", flac: "formatDescFlac",
  };
  P.formatDescriptionKey = (format) => P.FORMAT_DESC_KEYS[format] || "formatDescOpus";
  P.REMIX_FORMATS = ["wav", "flac", "mp3", "opus", "ogg"];
  P.LIMITER_MODES = ["dbfs", "truepeak", "softclip", "hardclip"];
  // When JavaScript and the APIs WaveSurfer needs are available, the waveform
  // player is the default. The explicit user choice (or a legacy non-HTML5
  // engine) always wins; see detectDefaultEngine()/restore().
  P.DEFAULT_ENGINE = "wavesurfer";
  P.CROSSFADE_MIN_MS = 0;
  P.CROSSFADE_MAX_MS = 3000;
  P.DEFAULT_FADE_OUT_MS = 700;
  P.DEFAULT_FADE_IN_MS = 500;
  // Effects are audible immediately through a live Web Audio chain. After a
  // configurable pause without knob movement the current track is baked once
  // into a static WAV, and playback switches to that baked waveform.
  P.DEFAULT_FX_BAKE_DELAY_MS = 10000;
  P.FX_BAKE_DELAY_MIN_MS = 1000;
  P.FX_BAKE_DELAY_MAX_MS = 60000;
  // Intro detection replaces the old fixed "skip the first 12 seconds" hack.
  // These are safety limits, not the offset we always jump to: the real skip
  // point is the first sustained sound after the initial quiet run.
  P.INTRO_SCAN_MAX_SEC = 90;
  P.INTRO_WINDOW_SEC = 0.02;
  P.INTRO_MIN_QUIET_SEC = 1;
  P.INTRO_MIN_SOUND_SEC = 0.24;
  P.INTRO_LEAD_SEC = 0.1;
  // Conservative defaults: quiet music should not be mistaken for silence.
  P.DEFAULT_SILENCE_DB = -38;
  P.DEFAULT_INTRO_MAX_SEC = 45;

  /* The player used to be the only untranslated part of the site. Keep its
     wording here (and mirror the site's RU/EN switch) instead of baking one
     language into the injected markup. */
  P.PLAYER_I18N = {
    ru: {
      nothingPlaying: "Ничего не играет",
      prev: "Предыдущий трек", play: "Воспроизвести", pause: "Пауза", next: "Следующий трек",
      queue: "Очередь треков", clearQueue: "Очистить", closeQueue: "Закрыть очередь",
      queueEmpty: "Очередь пуста. Добавьте треки кнопкой «+» в каталоге.",
      shuffleOn: "Перемешивание включено", shuffleOff: "Перемешивание выключено",
      repeatOff: "Повтор: выключен", repeatAll: "Повтор: весь релиз", repeatOne: "Повтор: один трек",
      muteOn: "Включить звук", muteOff: "Выключить звук",
      fxChainEnable: "Включить обработку эффектов", fxChainDisable: "Выключить обработку эффектов",
      settings: "Настройки плеера", closeSettings: "Закрыть настройки",
      share: "Поделиться настройками",
      saveShareSection: "Сохранение и обмен настройками",
      saveShareHint: "Поделитесь ссылкой на текущие настройки, сохраните пресет звуковой обработки или создайте файл ремикса.",
      shareHint: "Ссылка откроет плеер с вашими настройками: движок, формат, скорость, эквалайзер и эффекты.",
      shareCopy: "Скопировать ссылку", shareCopied: "Ссылка скопирована",
      shareFailed: "Не удалось скопировать ссылку",
      shareManual: "Ссылка готова — скопируйте её из поля",
      close: "Остановить и закрыть плеер", loading: "Загрузка трека",
      collapse: "Свернуть плеер", expand: "Развернуть плеер", pin: "Закрепить плеер (не сворачивать автоматически)", unpin: "Открепить плеер (сворачивать автоматически)",
      processing: "Обработка трека",
      createRemix: "Создать ремикс", saveRemix: "Сохранить ремикс", loadRemix: "Загрузить ремикс",
      remixSection: "Ремикс",
      remixFileTitle: "Файл ремикса",
      remixHint: "«Создать ремикс» запекает текущие эффекты сразу. «Сохранить ремикс» скачивает готовый файл в выбранном формате. Исходные файлы не перезаписываются.",
      remixFormat: "Формат файла ремикса",
      remixSaved: "Ремикс сохранён", remixLoaded: "Загружен ремикс — исходный файл не перезаписывается",
      remixCreated: "Ремикс создан и запечён в звуковую волну", remixEncoding: "Кодирую {format}…",
      remixNoTrack: "Сначала включите трек", remixNoFx: "Включите хотя бы один эффект",
      remixError: "Не удалось обработать ремикс",
      remixUnsupported: "Формат {format} недоступен в этом браузере — выберите WAV или FLAC",
      remixPresetsTitle: "Пресеты ремикса",
      saveRemixPreset: "Сохранить пресет ремикса",
      remixPresetName: "Название пресета ремикса",
      remixPresetNamePlaceholder: "Название пресета (необязательно)",
      remixPresetsHint: "Пресет сохраняет только звуковую обработку: эффекты, эквалайзер и лимитер. Нажмите на пресет, чтобы применить его к текущему треку.",
      remixPresetDefault: "Пресет {n}",
      remixPresetSaved: "Пресет ремикса «{name}» сохранён",
      remixPresetApplied: "Применён пресет ремикса «{name}»",
      remixPresetDeleted: "Пресет ремикса «{name}» удалён",
      remixPresetLimit: "Достигнут предел: можно сохранить не более {max} пресетов",
      remixPresetNotFound: "Пресет не найден",
      remixPresetApply: "Применить пресет «{name}»",
      remixPresetDelete: "Удалить пресет «{name}»",
      remixPresetsEmpty: "Сохранённых пресетов пока нет",
      remixPresetSaveError: "Не удалось сохранить пресет",
      position: "Позиция трека", volume: "Громкость",
      settingsHint: "Плеер универсальный: движок и поведение выбираются здесь и сохраняются для всего сайта.",
      engine: "Движок воспроизведения",
      engineHtml5: "HTML5 (встроенный в браузер)", engineWavesurfer: "WaveSurfer.js (форма волны)",
      enginePeaks: "Peaks.js (форма волны)", engineHowler: "Howler.js (аудио + живой сигнал)",
      engineWaviz: "Waviz (визуализация)",
      engineDefaultHint: "По умолчанию используется WaveSurfer.js: JavaScript и нужные браузерные API определяются автоматически, при ошибке загрузки включается HTML5. Выбранный здесь движок сохраняется как явный выбор.",
      format: "Формат аудиофайла", behavior: "Поведение",
      formatDescOpus: "Самый компактный файл при том же качестве. Хорош для музыки и экономии трафика, но не все старые плееры его понимают.",
      formatDescMp3: "Самый совместимый вариант: работает почти везде. Чуть тяжелее Opus при том же качестве — выбор, если нужен максимум устройств.",
      formatDescWav: "Без сжатия и потерь: эталонное качество, но самый большой файл. Подходит для точного прослушивания и монтажа.",
      formatDescFlac: "Сжатие без потерь: качество как у WAV, файл заметно меньше. Лучший баланс, если плеер поддерживает FLAC.",
      formatFallbackHint: "Если файл в выбранном формате отсутствует, плеер возьмёт доступный.",
      autoNext: "Играть следующий трек автоматически",
      rememberPosition: "Запоминать позицию трека",
      crossfade: "Плавный переход между треками",
      skipIntroAuto: "Пропускать начальную тишину автоматически",
      silenceThreshold: "Порог тишины", introMax: "Максимум интро",
      thresholdHint: "Тише этого уровня считается тишиной. Чем ниже число, тем меньше вы пропускаете.",
      introMaxHint: "Дальше этого времени интро не ищется, чтобы не перескочить в начало музыки.",
      fadeLabel: "Появление / затухание", fadeIn: "Появление", fadeOut: "Затухание",
      fadeInEnable: "Включить появление", fadeOutEnable: "Включить затухание",
      fadeHint: "Появление и затухание включаются отдельно. Длительности настраиваются независимо; общий плавный переход между треками задаётся выше.",
      playbackRate: "Скорость воспроизведения",
      playbackRateHint: "Ползунок меняет темп от 0.1x до 10x. Режим скорости задаёт пресет темпа, режим изменения тона — стиль воспроизведения.",
      playbackMode: "Режим скорости",
      pitchMode: "Режим изменения тона",
      modeNormal: "Обычная (1x)", modeSlow025: "0.25x", modeSlow05: "0.5x", modeSlow075: "0.75x",
      modeFast125: "1.25x", modeFast15: "1.5x", modeFast2: "2x", modeFast3: "3x", modeCustom: "Своя",
      pitchPreserve: "Сохранять тон",
      pitchVinyl: "Винил/лента (тон меняется)",
      pitchTape: "Тональный (стабильный тон)",
      equalizer: "Параметрический эквалайзер",
      eqEnable: "Включить эквалайзер",
      eqHint: "Визуальная кривая показывает суммарный отклик. Добавляйте фильтры и меняйте тип, частоту, усиление и Q.",
      eqCanvasHint: "Перетаскивайте точки на кривой: по горизонтали — частота, по вертикали — усиление.",
      limiter: "Лимитер 0 dBFS",
      limiterMode: "Режим лимитера",
      limiterModeHint: "dBFS — пиковый лимитер; true peak — 4× оверсемплинг и запас по межсэмпльным пикам; soft clip — мягкое насыщение; hard clip — жёсткое цифровое ограничение.",
      limiterDbfs: "dBFS (пиковый)", limiterTruePeak: "True peak (4×)",
      limiterSoftClip: "Soft clip", limiterHardClip: "Hard clip",
      limiterHint: "Ограничивает выход после эквалайзера в выбранном режиме.",
      limiterMeter: "Пик после лимитера",
      effects: "Эффекты",
      fxChainLabel: "Обработка эффектов",
      fxExpand: "Развернуть настройки эффекта",
      fxCollapse: "Свернуть настройки эффекта",
      fxSectionExpand: "Развернуть эффекты",
      fxSectionCollapse: "Свернуть эффекты",
      effectsHint: "Цепочка: компрессор → дисторшн → сатурация → фейзер → тремоло → вибрато → ринг-модулятор → хорус → флейзер → дилей → реверб. Изменения слышны сразу через живую обработку; после паузы в настройках эффект запекается в звуковую волну. Холсты интерактивны: перетаскивайте их или используйте ползунки.",
      fxDocs: "Подробное описание эффектов в заметках",
      fxBakeDelay: "Ожидание до запекания", fxBakeDelayHint: "Секунд бездействия после последнего изменения эффекта, прежде чем начать запекание.",
      effectRendering: "Запекаю эффекты в трек…", effectReady: "Эффекты запечены в звуковую волну",
      effectCountdown: "Живой эффект · запекание через {s} с",
      effectLive: "Живой эффект · запекание после {s} с бездействия",
      effectUnavailable: "Не удалось запечь эффекты — играет оригинальный файл",
      compressor: "Компрессор", compressorEnable: "Включить компрессор",
      compressorHint: "Сужает динамический диапазон: сигнал громче порога ослабляется с заданным соотношением. Атака и релиз задают скорость срабатывания и возврата, колено — мягкость перехода у порога, makeup восполняет потерянную громкость.",
      compressorThreshold: "Порог", compressorRatio: "Соотношение", compressorAttack: "Атака",
      compressorRelease: "Релиз", compressorKnee: "Колено", compressorMakeup: "Усиление",
      distortion: "Дисторшн", distortionEnable: "Включить дисторшн",
      distortionHint: "Нелинейное искажение с мягким фильтром тона после формы сигнала.",
      drive: "Степень", tone: "Тон", mix: "Смесь",
      saturation: "Сатурация", saturationEnable: "Включить сатурацию",
      saturationHint: "Мягкое аналоговое насыщение: тёплые гармоники и ламповый/ленточный характер без резкого перегруза.",
      phaser: "Фейзер", phaserEnable: "Включить фейзер",
      phaserHint: "Каскад allpass-фильтров с LFO создаёт круговое, пульсирующее сканирование спектра.",
      tremolo: "Тремоло", tremoloEnable: "Включить тремоло",
      tremoloHint: "Периодическое изменение громкости: пульсация амплитуды по скорости и глубине LFO.",
      vibrato: "Вибрато", vibratoEnable: "Включить вибрато",
      vibratoHint: "Периодическое изменение высоты тона через модуляцию небольшой задержки — дрожащий, колеблющийся звук.",
      ringmod: "Ринг-модулятор", ringmodEnable: "Включить ринг-модулятор",
      ringmodHint: "Перемножение сигнала и несущего генератора даёт металлические, диссонирующие тембры.",
      rateHz: "Частота LFO", carrierFreq: "Частота несущей",
      chorus: "Хорус", chorusEnable: "Включить хорус",
      chorusHint: "Модуляция задержки создаёт эффект хора и ленточного вибрато.",
      rate: "Скорость LFO", depth: "Глубина",
      flanger: "Флейзер", flangerEnable: "Включить флейзер",
      flangerHint: "Короткая модулируемая задержка с обратной связью даёт металлический свист и движение спектра.",
      delay: "Дилей", delayEnable: "Включить дилей",
      delayHint: "Повторы с затуханием: время задержки, обратная связь и смесь с оригиналом.",
      delayTime: "Время", feedback: "Обратная связь",
      reverb: "Реверб", reverbEnable: "Включить реверб",
      reverbHint: "Синтетическая impulse-характеристика с регулируемым временем затухания.",
      decay: "Затухание",
      fxCanvasCompressorHint: "Горизонталь — порог, вертикаль — соотношение сжатия.",
      fxCanvasDistortionHint: "Горизонталь — тон, вертикаль — степень искажения.",
      fxCanvasSaturationHint: "Горизонталь — тон, вертикаль — мягкость насыщения.",
      fxCanvasPhaserHint: "Горизонталь — скорость LFO, вертикаль — глубина.",
      fxCanvasTremoloHint: "Горизонталь — скорость LFO, вертикаль — глубина.",
      fxCanvasVibratoHint: "Горизонталь — скорость LFO, вертикаль — глубина.",
      fxCanvasRingmodHint: "Горизонталь — частота несущей, вертикаль — глубина.",
      fxCanvasChorusHint: "Горизонталь — скорость LFO, вертикаль — глубина.",
      fxCanvasFlangerHint: "Горизонталь — скорость LFO, вертикаль — глубина.",
      fxCanvasDelayHint: "Горизонталь — время задержки, вертикаль — обратная связь.",
      fxCanvasReverbHint: "Горизонталь — затухание, вертикаль — смесь.",
      eqAdd: "Добавить фильтр",
      eqReset: "Сбросить эквалайзер",
      eqFreq: "Частота", eqGain: "Усиление", eqQ: "Q", eqType: "Тип", eqRemove: "Удалить",
      off: "выкл", ms: "мс", s: "с", db: "дБ",
      playNext: "Играть следующим: {title}", removeQueue: "Убрать из очереди: {title}",
    },
    en: {
      nothingPlaying: "Nothing is playing",
      prev: "Previous track", play: "Play", pause: "Pause", next: "Next track",
      queue: "Track queue", clearQueue: "Clear", closeQueue: "Close queue",
      queueEmpty: "The queue is empty. Add tracks with the “+” button in the catalog.",
      shuffleOn: "Shuffle on", shuffleOff: "Shuffle off",
      repeatOff: "Repeat: off", repeatAll: "Repeat: album", repeatOne: "Repeat: one track",
      muteOn: "Unmute", muteOff: "Mute",
      fxChainEnable: "Enable effects processing", fxChainDisable: "Disable effects processing",
      settings: "Player settings", closeSettings: "Close settings",
      share: "Share settings",
      saveShareSection: "Save and share settings",
      saveShareHint: "Share a link to your current settings, save a sound-processing preset, or create a remix file.",
      shareHint: "The link opens the player with your settings: engine, format, speed, equalizer and effects.",
      shareCopy: "Copy link", shareCopied: "Link copied",
      shareFailed: "Could not copy the link",
      shareManual: "Link ready — copy it from the field",
      close: "Stop and close the player", loading: "Loading track",
      collapse: "Collapse player", expand: "Expand player", pin: "Pin player (disable auto-collapse)", unpin: "Unpin player (enable auto-collapse)",
      processing: "Processing track",
      createRemix: "Create remix", saveRemix: "Save remix", loadRemix: "Load remix",
      remixSection: "Remix",
      remixFileTitle: "Remix file",
      remixHint: "“Create remix” bakes the current effects immediately. “Save remix” downloads the result in the selected format. Source files are never overwritten.",
      remixFormat: "Remix file format",
      remixSaved: "Remix saved", remixLoaded: "Remix loaded — the source file is not modified",
      remixCreated: "Remix created and baked into the waveform", remixEncoding: "Encoding {format}…",
      remixNoTrack: "Start a track first", remixNoFx: "Enable at least one effect",
      remixError: "Could not process the remix",
      remixUnsupported: "The {format} format is not available in this browser — choose WAV or FLAC",
      remixPresetsTitle: "Remix presets",
      saveRemixPreset: "Save remix preset",
      remixPresetName: "Remix preset name",
      remixPresetNamePlaceholder: "Preset name (optional)",
      remixPresetsHint: "A preset stores only sound processing: effects, equalizer and limiter. Click a preset to apply it to the current track.",
      remixPresetDefault: "Preset {n}",
      remixPresetSaved: "Remix preset “{name}” saved",
      remixPresetApplied: "Applied remix preset “{name}”",
      remixPresetDeleted: "Remix preset “{name}” deleted",
      remixPresetLimit: "Limit reached: you can save up to {max} presets",
      remixPresetNotFound: "Preset not found",
      remixPresetApply: "Apply preset “{name}”",
      remixPresetDelete: "Delete preset “{name}”",
      remixPresetsEmpty: "No saved presets yet",
      remixPresetSaveError: "Could not save the preset",
      position: "Track position", volume: "Volume",
      settingsHint: "The player is universal: pick an engine and behaviour here; settings are saved site-wide.",
      engine: "Playback engine",
      engineHtml5: "HTML5 (built into the browser)", engineWavesurfer: "WaveSurfer.js (waveform)",
      enginePeaks: "Peaks.js (waveform)", engineHowler: "Howler.js (audio + live signal)",
      engineWaviz: "Waviz (visualisation)",
      engineDefaultHint: "WaveSurfer.js is the default when JavaScript and the required browser APIs are available; if loading fails, HTML5 takes over. An explicit choice here is remembered.",
      format: "Audio format", behavior: "Behaviour",
      formatDescOpus: "Smallest file at the same quality. Great for music and saving bandwidth, but some older players cannot read it.",
      formatDescMp3: "The most compatible option: works almost everywhere. Slightly larger than Opus at the same quality — pick it for maximum device support.",
      formatDescWav: "Uncompressed and lossless: reference sound, but the largest file. Best for critical listening and editing.",
      formatDescFlac: "Lossless compression: WAV quality in a much smaller file. The best balance when your player supports FLAC.",
      formatFallbackHint: "If a file in the selected format is missing, the player falls back to an available one.",
      autoNext: "Play the next track automatically",
      rememberPosition: "Remember track position",
      crossfade: "Smooth transition between tracks",
      skipIntroAuto: "Skip initial silence automatically",
      silenceThreshold: "Silence threshold", introMax: "Intro limit",
      thresholdHint: "Anything quieter than this counts as silence. Lower values skip less.",
      introMaxHint: "The intro search stops here so the music itself is never skipped.",
      fadeLabel: "Fade in / fade out", fadeIn: "Fade in", fadeOut: "Fade out",
      fadeInEnable: "Enable fade in", fadeOutEnable: "Enable fade out",
      fadeHint: "Fade in and fade out are switched independently. Durations are separate; the overall overlap between tracks is set above.",
      playbackRate: "Playback speed",
      playbackRateHint: "Slider changes tempo from 0.1x to 10x. Speed mode sets tempo preset; pitch mode sets playback style.",
      playbackMode: "Speed mode",
      pitchMode: "Pitch mode",
      modeNormal: "Normal (1x)", modeSlow025: "0.25x", modeSlow05: "0.5x", modeSlow075: "0.75x",
      modeFast125: "1.25x", modeFast15: "1.5x", modeFast2: "2x", modeFast3: "3x", modeCustom: "Custom",
      pitchPreserve: "Preserve pitch",
      pitchVinyl: "Vinyl/tape (pitch changes)",
      pitchTape: "Tonal (stable pitch)",
      equalizer: "Parametric equalizer",
      eqEnable: "Enable equalizer",
      eqHint: "The curve shows the combined response. Add filters and adjust type, frequency, gain, and Q.",
      eqCanvasHint: "Drag points on the curve: horizontal is frequency, vertical is gain.",
      limiter: "0 dBFS limiter",
      limiterMode: "Limiter mode",
      limiterModeHint: "dBFS — sample-peak limiter; true peak — 4× oversampling with intersample headroom; soft clip — gentle saturation; hard clip — hard digital ceiling.",
      limiterDbfs: "dBFS (peak)", limiterTruePeak: "True peak (4×)",
      limiterSoftClip: "Soft clip", limiterHardClip: "Hard clip",
      limiterHint: "Limits the output after the equalizer using the selected mode.",
      limiterMeter: "Post-limiter peak",
      effects: "Effects",
      fxChainLabel: "Effects processing",
      fxExpand: "Expand effect settings",
      fxCollapse: "Collapse effect settings",
      fxSectionExpand: "Expand effects",
      fxSectionCollapse: "Collapse effects",
      effectsHint: "Chain: compressor → distortion → saturation → phaser → tremolo → vibrato → ring modulator → chorus → flanger → delay → reverb. Changes are audible immediately through live processing; after a pause the effect is baked into the waveform. The canvases are interactive: drag them or use the sliders.",
      fxDocs: "Detailed effect descriptions in the notes",
      fxBakeDelay: "Bake delay", fxBakeDelayHint: "Seconds of inactivity after the last effect change before baking starts.",
      effectRendering: "Baking effects into the track…", effectReady: "Effects baked into the waveform",
      effectCountdown: "Live effect · baking in {s} s",
      effectLive: "Live effect · bakes after {s} s of inactivity",
      effectUnavailable: "Could not bake effects — playing the original file",
      compressor: "Compressor", compressorEnable: "Enable compressor",
      compressorHint: "Narrows the dynamic range: signal above the threshold is attenuated by the ratio. Attack and release control response speed, knee softens the transition at the threshold, and makeup gain restores lost level.",
      compressorThreshold: "Threshold", compressorRatio: "Ratio", compressorAttack: "Attack",
      compressorRelease: "Release", compressorKnee: "Knee", compressorMakeup: "Makeup",
      distortion: "Distortion", distortionEnable: "Enable distortion",
      distortionHint: "Non-linear shaping with a gentle tone filter after the waveshaper.",
      drive: "Drive", tone: "Tone", mix: "Mix",
      saturation: "Saturation", saturationEnable: "Enable saturation",
      saturationHint: "Warm analogue-style saturation: smooth harmonics and tape/tube character without harsh overdrive.",
      phaser: "Phaser", phaserEnable: "Enable phaser",
      phaserHint: "A cascade of allpass filters with an LFO creates a circular, sweeping spectrum.",
      tremolo: "Tremolo", tremoloEnable: "Enable tremolo",
      tremoloHint: "Regular amplitude modulation: pulsing volume controlled by LFO rate and depth.",
      vibrato: "Vibrato", vibratoEnable: "Enable vibrato",
      vibratoHint: "Regular pitch modulation through a small modulated delay — a wobbling, breathing tone.",
      ringmod: "Ring modulator", ringmodEnable: "Enable ring modulator",
      ringmodHint: "Multiplying the signal by a carrier oscillator produces metallic, dissonant timbres.",
      rateHz: "LFO rate", carrierFreq: "Carrier frequency",
      chorus: "Chorus", chorusEnable: "Enable chorus",
      chorusHint: "Modulated delay creates a choir/tape vibrato texture.",
      rate: "LFO rate", depth: "Depth",
      flanger: "Flanger", flangerEnable: "Enable flanger",
      flangerHint: "A short modulated delay with feedback creates a metallic sweep and moving spectrum.",
      delay: "Delay", delayEnable: "Enable delay",
      delayHint: "Decaying repeats: delay time, feedback, and mix with the original signal.",
      delayTime: "Time", feedback: "Feedback",
      reverb: "Reverb", reverbEnable: "Enable reverb",
      reverbHint: "Synthetic impulse response with adjustable decay time.",
      decay: "Decay",
      fxCanvasCompressorHint: "Horizontal — threshold, vertical — compression ratio.",
      fxCanvasDistortionHint: "Horizontal — tone, vertical — drive.",
      fxCanvasSaturationHint: "Horizontal — tone, vertical — warmth.",
      fxCanvasPhaserHint: "Horizontal — LFO rate, vertical — depth.",
      fxCanvasTremoloHint: "Horizontal — LFO rate, vertical — depth.",
      fxCanvasVibratoHint: "Horizontal — LFO rate, vertical — depth.",
      fxCanvasRingmodHint: "Horizontal — carrier frequency, vertical — depth.",
      fxCanvasChorusHint: "Horizontal — LFO rate, vertical — depth.",
      fxCanvasFlangerHint: "Horizontal — LFO rate, vertical — depth.",
      fxCanvasDelayHint: "Horizontal — delay time, vertical — feedback.",
      fxCanvasReverbHint: "Horizontal — decay, vertical — mix.",
      eqAdd: "Add filter",
      eqReset: "Reset equalizer",
      eqFreq: "Frequency", eqGain: "Gain", eqQ: "Q", eqType: "Type", eqRemove: "Remove",
      off: "off", ms: "ms", s: "s", db: "dB",
      playNext: "Play next: {title}", removeQueue: "Remove from queue: {title}",
    },
    et: {
      nothingPlaying: "Midagi ei mängi",
      prev: "Eelmine lugu", play: "Esita", pause: "Paus", next: "Järgmine lugu",
      queue: "Lugude järjekord", clearQueue: "Tühjenda", closeQueue: "Sulge järjekord",
      queueEmpty: "Järjekord on tühi. Lisa lugusid kataloogis nupuga „+“.",
      shuffleOn: "Juhuslik esitus sees", shuffleOff: "Juhuslik esitus väljas",
      repeatOff: "Kordamine: välja", repeatAll: "Kordamine: kogu album", repeatOne: "Kordamine: üks lugu",
      muteOn: "Lülita heli sisse", muteOff: "Lülita heli välja",
      fxChainEnable: "Lülita efektitöötlus sisse", fxChainDisable: "Lülita efektitöötlus välja",
      settings: "Pleieri seaded", closeSettings: "Sulge seaded",
      share: "Jaga seadeid",
      saveShareSection: "Seadete salvestamine ja jagamine",
      saveShareHint: "Jaga linki praeguste seadetega, salvesta helitöötluse eelseade või loo remiksifail.",
      shareHint: "Link avab pleieri sinu seadetega: mootor, vorming, kiirus, ekvalisaator ja efektid.",
      shareCopy: "Kopeeri link", shareCopied: "Link kopeeritud",
      shareFailed: "Linki ei õnnestunud kopeerida",
      shareManual: "Link on valmis — kopeeri see väljalt",
      close: "Peata ja sulge pleier", loading: "Loo laadimine",
      collapse: "Ahenda pleier", expand: "Laienda pleier", pin: "Kinnita pleier (ära ahenda automaatselt)", unpin: "Vabasta pleier (ahenda automaatselt)",
      processing: "Loo töötlemine",
      createRemix: "Loo remiks", saveRemix: "Salvesta remiks", loadRemix: "Laadi remiks",
      remixSection: "Remiks",
      remixFileTitle: "Remiksifail",
      remixHint: "„Remiksi loomine“ kirjutab praegused efektid kohe sisse. „Remiksi salvestamine“ laadib tulemuse alla valitud vormingus. Algfaile ei kirjutata kunagi üle.",
      remixFormat: "Remiksi failivorming",
      remixSaved: "Remiks salvestatud", remixLoaded: "Remiks laaditud — algfaili ei muudetud",
      remixCreated: "Remiks loodud ja helilainesse sisse kirjutatud", remixEncoding: "Kodeerin {format}…",
      remixNoTrack: "Käivita esmalt lugu", remixNoFx: "Lülita sisse vähemalt üks efekt",
      remixError: "Remiksi ei õnnestunud töödelda",
      remixUnsupported: "Vorming {format} pole selles brauseris saadaval — vali WAV või FLAC",
      remixPresetsTitle: "Remiksi eelseaded",
      saveRemixPreset: "Salvesta remiksi eelseade",
      remixPresetName: "Remiksi eelseadistuse nimi",
      remixPresetNamePlaceholder: "Eelseadistuse nimi (valikuline)",
      remixPresetsHint: "Eelseade salvestab ainult helitöötluse: efektid, ekvalisaator ja limiiter. Klõpsake eelseadet, et seda praegusele loole rakendada.",
      remixPresetDefault: "Eelseade {n}",
      remixPresetSaved: "Remiksi eelseade „{name}“ salvestatud",
      remixPresetApplied: "Rakendatud remiksi eelseade „{name}“",
      remixPresetDeleted: "Remiksi eelseade „{name}“ kustutatud",
      remixPresetLimit: "Piirang saavutatud: maksimaalselt {max} eelseadet",
      remixPresetNotFound: "Eelseadistust ei leitud",
      remixPresetApply: "Rakenda eelseade „{name}“",
      remixPresetDelete: "Kustuta eelseade „{name}“",
      remixPresetsEmpty: "Salvestatud eelseadeid pole",
      remixPresetSaveError: "Eelseadistust ei õnnestunud salvestada",
      position: "Loo positsioon", volume: "Helitugevus",
      settingsHint: "Pleier on universaalne: vali siin mootor ja käitumine; seaded salvestatakse kogu saidi jaoks.",
      engine: "Esitusmootor",
      engineHtml5: "HTML5 (brauserisse ehitatud)", engineWavesurfer: "WaveSurfer.js (helilaine)",
      enginePeaks: "Peaks.js (helilaine)", engineHowler: "Howler.js (heli + otse-signaal)",
      engineWaviz: "Waviz (visualiseerimine)",
      engineDefaultHint: "Vaikimisi kasutatakse WaveSurfer.jsi, kui JavaScript ja vajalikud brauseri API-d on saadaval; laadimise ebaõnnestumisel võtab üle HTML5. Siin tehtud valik salvestatakse.",
      format: "Helifaili vorming", behavior: "Käitumine",
      formatDescOpus: "Kõige väiksem fail sama kvaliteedi juures. Hea muusika ja andmeliikluse säästmiseks, aga mõned vanad pleierid ei loe seda.",
      formatDescMp3: "Kõige ühilduvam valik: töötab peaaegu kõikjal. Sama kvaliteedi juures veidi suurem kui Opus — vali, kui vajad maksimaalset seadmete tuge.",
      formatDescWav: "Kokkupakkimata ja kadudeta: etalonheli, aga suurim fail. Sobib täpseks kuulamiseks ja montaažiks.",
      formatDescFlac: "Kadudeta pakkimine: WAV-i kvaliteet märksa väiksemas failis. Parim tasakaal, kui pleier toetab FLAC-i.",
      formatFallbackHint: "Kui valitud vormingus faili pole, kasutab pleier saadaolevat.",
      autoNext: "Esita järgmine lugu automaatselt",
      rememberPosition: "Mäleta loo positsiooni",
      crossfade: "Sujuv üleminek lugude vahel",
      skipIntroAuto: "Jäta alguse vaikus automaatselt vahele",
      silenceThreshold: "Vaikuse lävi", introMax: "Sissejuhatuse piir",
      thresholdHint: "Sellest vaiksem loetakse vaikuseks. Madalamad väärtused jätavad vähem vahele.",
      introMaxHint: "Sissejuhatuse otsing lõppeb siin, et muusika ise ei jääks vahele.",
      fadeLabel: "Fade sisse / fade välja", fadeIn: "Fade sisse", fadeOut: "Fade välja",
      fadeInEnable: "Lülita fade sisse", fadeOutEnable: "Lülita fade välja",
      fadeHint: "Fade sisse ja fade välja lülitatakse eraldi. Kestused on sõltumatud; lugude vaheline kattumine seadistatakse ülal.",
      playbackRate: "Esituskiirus",
      playbackRateHint: "Liugur muudab tempo vahemikus 0,1x kuni 10x. Kiirusrežiim määrab tempo eelseadistuse, helikõrguse režiim esitusstiili.",
      playbackMode: "Kiirusrežiim",
      pitchMode: "Helikõrguse režiim",
      modeNormal: "Tavaline (1x)", modeSlow025: "0.25x", modeSlow05: "0.5x", modeSlow075: "0.75x",
      modeFast125: "1.25x", modeFast15: "1.5x", modeFast2: "2x", modeFast3: "3x", modeCustom: "Oma",
      pitchPreserve: "Säilita helikõrgus",
      pitchVinyl: "Vinüül/lint (helikõrgus muutub)",
      pitchTape: "Tonaalne (stabiilne helikõrgus)",
      equalizer: "Parameetriline ekvalisaator",
      eqEnable: "Lülita ekvalisaator sisse",
      eqHint: "Kõver näitab kombineeritud sageduskarakteristikut. Lisa filtreid ja kohanda tüüpi, sagedust, võimendust ja Q.",
      eqCanvasHint: "Lohista punkte kõveral: horisontaalne on sagedus, vertikaalne võimendus.",
      limiter: "0 dBFS limiiter",
      limiterMode: "Limiiteri režiim",
      limiterModeHint: "dBFS — näidipõhine tippude limiiter; true peak — 4× ülediskretiseerimise ja näidipõhiste tippude varuga; soft clip — pehme küllastus; hard clip — kõva digitaalne piirang.",
      limiterDbfs: "dBFS (tipp)", limiterTruePeak: "True peak (4×)",
      limiterSoftClip: "Soft clip", limiterHardClip: "Hard clip",
      limiterHint: "Piirab väljundit pärast ekvalisaatorit valitud režiimis.",
      limiterMeter: "Tipp pärast limiiterit",
      effects: "Efektid",
      fxChainLabel: "Efektitöötlus",
      fxExpand: "Laienda efekti seadeid",
      fxCollapse: "Ahenda efekti seadeid",
      fxSectionExpand: "Laienda efekte",
      fxSectionCollapse: "Ahenda efekte",
      effectsHint: "Ahel: kompresor → moonutus → küllastus → phaser → tremolo → vibrato → ringmodulaator → chorus → flanger → delay → reverb. Muudatused on kohe kuuldavad otsetöötluse kaudu; pärast pausi kirjutatakse efekt helilainesse. Lõuendid on interaktiivsed: lohista neid või kasuta liugureid.",
      fxDocs: "Efektide üksikasjalikud kirjeldused märkmetes",
      fxBakeDelay: "Sissekirjutamise viivitus", fxBakeDelayHint: "Sekundeid pärast viimast efektimuudatust enne sissekirjutamise algust.",
      effectRendering: "Kirjutan efekte lugu…", effectReady: "Efektid on helilainesse kirjutatud",
      effectCountdown: "Otseefekt · sissekirjutamine {s} s pärast",
      effectLive: "Otseefekt · kirjutatakse sisse pärast {s} s vaikimist",
      effectUnavailable: "Efekte ei õnnestunud sisse kirjutada — mängib algfail",
      compressor: "Kompresor", compressorEnable: "Lülita kompresor sisse",
      compressorHint: "Kitsendab dünaamilist ulatust: lävest valjemat signaali nõrgestatakse vastavalt suhtele. Atakk ja vabastus määravad reageerimise kiiruse, põlv pehmendab üleminekut lävel ning makeup kompenseerib kaotatud helitugevust.",
      compressorThreshold: "Lävi", compressorRatio: "Suhe", compressorAttack: "Atakk",
      compressorRelease: "Vabastus", compressorKnee: "Põlv", compressorMakeup: "Makeup",
      distortion: "Moonutus", distortionEnable: "Lülita moonutus sisse",
      distortionHint: "Mitte-lineaarne kujundamine pehme toonifiltriga pärast lainekuju muundajat.",
      drive: "Ülekoormus", tone: "Toon", mix: "Segu",
      saturation: "Küllastus", saturationEnable: "Lülita küllastus sisse",
      saturationHint: "Soe analooglaadne küllastus: sujuvad harmoonikud ja lindi/lambu iseloom ilma kareda ülekoormuseta.",
      phaser: "Phaser", phaserEnable: "Lülita phaser sisse",
      phaserHint: "Allpass-filtrite kaskaad koos LFO-ga loob ringleva, pühkiva spektri.",
      tremolo: "Tremolo", tremoloEnable: "Lülita tremolo sisse",
      tremoloHint: "Korrapärane amplituudi modulatsioon: pulseeriv helitugevus LFO kiirusel ja sügavusel.",
      vibrato: "Vibrato", vibratoEnable: "Lülita vibrato sisse",
      vibratoHint: "Korrapärane helikõrguse modulatsioon väikese moduleeritud viivituse kaudu — võbisev, hingav toon.",
      ringmod: "Ringmodulaator", ringmodEnable: "Lülita ringmodulaator sisse",
      ringmodHint: "Signaali korrutamine kandja generaatoriga annab metallilised, dissonantsed tämbrid.",
      rateHz: "LFO kiirus", carrierFreq: "Kandja sagedus",
      chorus: "Chorus", chorusEnable: "Lülita chorus sisse",
      chorusHint: "Moduleeritud viivitus loob koori/lindi vibrato tekstuuri.",
      rate: "LFO kiirus", depth: "Sügavus",
      flanger: "Flanger", flangerEnable: "Lülita flanger sisse",
      flangerHint: "Lühike moduleeritud viivitus koos tagasisidega annab metallilise pühkuse ja liikuva spektri.",
      delay: "Delay", delayEnable: "Lülita delay sisse",
      delayHint: "Vaheneavad kordused: viivitusaeg, tagasiside ja segu algsignaaliga.",
      delayTime: "Aeg", feedback: "Tagasiside",
      reverb: "Reverb", reverbEnable: "Lülita reverb sisse",
      reverbHint: "Sünteetiline impulsikarakteristik reguleeriva järelkaja ajaga.",
      decay: "Järelkaja",
      fxCanvasCompressorHint: "Horisontaalne — lävi, vertikaalne — kompressiooni suhe.",
      fxCanvasDistortionHint: "Horisontaalne — toon, vertikaalne — ülekoormus.",
      fxCanvasSaturationHint: "Horisontaalne — toon, vertikaalne — soe küllastus.",
      fxCanvasPhaserHint: "Horisontaalne — LFO kiirus, vertikaalne — sügavus.",
      fxCanvasTremoloHint: "Horisontaalne — LFO kiirus, vertikaalne — sügavus.",
      fxCanvasVibratoHint: "Horisontaalne — LFO kiirus, vertikaalne — sügavus.",
      fxCanvasRingmodHint: "Horisontaalne — kandja sagedus, vertikaalne — sügavus.",
      fxCanvasChorusHint: "Horisontaalne — LFO kiirus, vertikaalne — sügavus.",
      fxCanvasFlangerHint: "Horisontaalne — LFO kiirus, vertikaalne — sügavus.",
      fxCanvasDelayHint: "Horisontaalne — viivitusaeg, vertikaalne — tagasiside.",
      fxCanvasReverbHint: "Horisontaalne — järelkaja, vertikaalne — segu.",
      eqAdd: "Lisa filter",
      eqReset: "Lähtesta ekvalisaator",
      eqFreq: "Sagedus", eqGain: "Võimendus", eqQ: "Q", eqType: "Tüüp", eqRemove: "Eemalda",
      off: "välja", ms: "ms", s: "s", db: "dB",
      playNext: "Esita järgmisena: {title}", removeQueue: "Eemalda järjekorrast: {title}",
    },
    de: {
      nothingPlaying: "Nichts wird abgespielt",
      prev: "Vorheriger Titel", play: "Abspielen", pause: "Pause", next: "Nächster Titel",
      queue: "Titelwarteschlange", clearQueue: "Leeren", closeQueue: "Warteschlange schließen",
      queueEmpty: "Die Warteschlange ist leer. Füge Titel mit der „+“-Taste im Katalog hinzu.",
      shuffleOn: "Zufallswiedergabe an", shuffleOff: "Zufallswiedergabe aus",
      repeatOff: "Wiederholung: aus", repeatAll: "Wiederholung: ganzes Album", repeatOne: "Wiederholung: ein Titel",
      muteOn: "Ton einschalten", muteOff: "Ton ausschalten",
      fxChainEnable: "Effektverarbeitung aktivieren", fxChainDisable: "Effektverarbeitung deaktivieren",
      settings: "Player-Einstellungen", closeSettings: "Einstellungen schließen",
      share: "Einstellungen teilen",
      saveShareSection: "Einstellungen speichern und teilen",
      saveShareHint: "Teile einen Link zu deinen aktuellen Einstellungen, speichere ein Klang-Preset oder erstelle eine Remix-Datei.",
      shareHint: "Der Link öffnet den Player mit deinen Einstellungen: Engine, Format, Geschwindigkeit, Equalizer und Effekte.",
      shareCopy: "Link kopieren", shareCopied: "Link kopiert",
      shareFailed: "Link konnte nicht kopiert werden",
      shareManual: "Link bereit — kopiere ihn aus dem Feld",
      close: "Player anhalten und schließen", loading: "Titel wird geladen",
      collapse: "Player einklappen", expand: "Player ausklappen", pin: "Player anheften (nicht automatisch einklappen)", unpin: "Player lösen (automatisch einklappen)",
      processing: "Titel wird verarbeitet",
      createRemix: "Remix erstellen", saveRemix: "Remix speichern", loadRemix: "Remix laden",
      remixSection: "Remix",
      remixFileTitle: "Remix-Datei",
      remixHint: "„Remix erstellen“ backt die aktuellen Effekte sofort ein. „Remix speichern“ lädt das Ergebnis im gewählten Format herunter. Quelldateien werden nie überschrieben.",
      remixFormat: "Remix-Dateiformat",
      remixSaved: "Remix gespeichert", remixLoaded: "Remix geladen — die Quelldatei wurde nicht verändert",
      remixCreated: "Remix erstellt und in die Wellenform gebacken", remixEncoding: "Kodiere {format}…",
      remixNoTrack: "Starte zuerst einen Titel", remixNoFx: "Aktiviere mindestens einen Effekt",
      remixError: "Der Remix konnte nicht verarbeitet werden",
      remixUnsupported: "Das Format {format} ist in diesem Browser nicht verfügbar — wähle WAV oder FLAC",
      remixPresetsTitle: "Remix-Presets",
      saveRemixPreset: "Remix-Preset speichern",
      remixPresetName: "Name des Remix-Presets",
      remixPresetNamePlaceholder: "Presetname (optional)",
      remixPresetsHint: "Ein Preset speichert nur die Klangverarbeitung: Effekte, Equalizer und Limiter. Klicke auf ein Preset, um es auf den aktuellen Titel anzuwenden.",
      remixPresetDefault: "Preset {n}",
      remixPresetSaved: "Remix-Preset „{name}“ gespeichert",
      remixPresetApplied: "Remix-Preset „{name}“ angewendet",
      remixPresetDeleted: "Remix-Preset „{name}“ gelöscht",
      remixPresetLimit: "Limit erreicht: maximal {max} Presets speicherbar",
      remixPresetNotFound: "Preset nicht gefunden",
      remixPresetApply: "Preset „{name}“ anwenden",
      remixPresetDelete: "Preset „{name}“ löschen",
      remixPresetsEmpty: "Noch keine gespeicherten Presets",
      remixPresetSaveError: "Preset konnte nicht gespeichert werden",
      position: "Titelposition", volume: "Lautstärke",
      settingsHint: "Der Player ist universell: Engine und Verhalten werden hier gewählt und siteweit gespeichert.",
      engine: "Wiedergabe-Engine",
      engineHtml5: "HTML5 (im Browser eingebaut)", engineWavesurfer: "WaveSurfer.js (Wellenform)",
      enginePeaks: "Peaks.js (Wellenform)", engineHowler: "Howler.js (Audio + Livesignal)",
      engineWaviz: "Waviz (Visualisierung)",
      engineDefaultHint: "Standardmäßig wird WaveSurfer.js verwendet, wenn JavaScript und die nötigen Browser-APIs verfügbar sind; bei einem Ladefehler übernimmt HTML5. Eine hier getroffene Wahl wird gespeichert.",
      format: "Audioformat", behavior: "Verhalten",
      formatDescOpus: "Die kleinste Datei bei gleicher Qualität. Gut für Musik und sparsamen Datentransfer, aber nicht alle alten Player können es lesen.",
      formatDescMp3: "Das kompatibelste Format: läuft fast überall. Bei gleicher Qualität etwas größer als Opus — sinnvoll für möglichst viele Geräte.",
      formatDescWav: "Unkomprimiert und verlustfrei: Referenzqualität, aber die größte Datei. Gut für genaues Hören und Bearbeitung.",
      formatDescFlac: "Verlustfreie Kompression: WAV-Qualität in deutlich kleinerer Datei. Der beste Kompromiss, wenn der Player FLAC unterstützt.",
      formatFallbackHint: "Fehlt eine Datei im gewählten Format, greift der Player auf eine verfügbare Version zurück.",
      autoNext: "Nächsten Titel automatisch abspielen",
      rememberPosition: "Titelposition merken",
      crossfade: "Sanfter Übergang zwischen Titeln",
      skipIntroAuto: "Anfängliche Stille automatisch überspringen",
      silenceThreshold: "Stilleschwelle", introMax: "Intro-Limit",
      thresholdHint: "Alles Leisere gilt als Stille. Niedrigere Werte überspringen weniger.",
      introMaxHint: "Die Introsuche endet hier, damit die Musik selbst nie übersprungen wird.",
      fadeLabel: "Einblenden / Ausblenden", fadeIn: "Einblenden", fadeOut: "Ausblenden",
      fadeInEnable: "Einblenden aktivieren", fadeOutEnable: "Ausblenden aktivieren",
      fadeHint: "Ein- und Ausblenden werden getrennt geschaltet. Die Dauern sind unabhängig; die Überblendung zwischen Titeln wird oben eingestellt.",
      playbackRate: "Wiedergabegeschwindigkeit",
      playbackRateHint: "Der Regler ändert das Tempo von 0,1x bis 10x. Der Geschwindigkeitsmodus legt ein Tempopreset fest, der Tonhöhenmodus den Wiedergabestil.",
      playbackMode: "Geschwindigkeitsmodus",
      pitchMode: "Tonhöhenmodus",
      modeNormal: "Normal (1x)", modeSlow025: "0,25x", modeSlow05: "0,5x", modeSlow075: "0,75x",
      modeFast125: "1,25x", modeFast15: "1,5x", modeFast2: "2x", modeFast3: "3x", modeCustom: "Eigene",
      pitchPreserve: "Tonhöhe beibehalten",
      pitchVinyl: "Vinyl/Band (Tonhöhe ändert sich)",
      pitchTape: "Tonal (stabile Tonhöhe)",
      equalizer: "Parametrischer Equalizer",
      eqEnable: "Equalizer aktivieren",
      eqHint: "Die Kurve zeigt die Gesamtreaktion. Füge Filter hinzu und passe Typ, Frequenz, Verstärkung und Q an.",
      eqCanvasHint: "Ziehe Punkte auf der Kurve: waagerecht die Frequenz, senkrecht die Verstärkung.",
      limiter: "0-dBFS-Limiter",
      limiterMode: "Limitermodus",
      limiterModeHint: "dBFS — Spitzenlimiter; true peak — 4× Oversampling mit Reserve für Samplespitzen; soft clip — sanfte Sättigung; hard clip — harte digitale Begrenzung.",
      limiterDbfs: "dBFS (Spitze)", limiterTruePeak: "True peak (4×)",
      limiterSoftClip: "Soft clip", limiterHardClip: "Hard clip",
      limiterHint: "Begrenzt den Ausgang nach dem Equalizer im gewählten Modus.",
      limiterMeter: "Spitze nach dem Limiter",
      effects: "Effekte",
      fxChainLabel: "Effektverarbeitung",
      fxExpand: "Effekteinstellungen ausklappen",
      fxCollapse: "Effekteinstellungen einklappen",
      fxSectionExpand: "Effekte ausklappen",
      fxSectionCollapse: "Effekte einklappen",
      effectsHint: "Kette: Kompressor → Verzerrung → Sättigung → Phaser → Tremolo → Vibrato → Ringmodulator → Chorus → Flanger → Delay → Reverb. Änderungen sind sofort über Live-Verarbeitung hörbar; nach einer Pause wird der Effekt in die Wellenform gebacken. Die Canvases sind interaktiv: ziehe sie oder nutze die Regler.",
      fxDocs: "Ausführliche Effektbeschreibungen in den Notizen",
      fxBakeDelay: "Verzögerung vor dem Backen", fxBakeDelayHint: "Sekunden ohne Aktivität nach der letzten Effektänderung, bevor das Backen beginnt.",
      effectRendering: "Effekte werden in den Titel gebacken…", effectReady: "Effekte in die Wellenform gebacken",
      effectCountdown: "Live-Effekt · Backen in {s} s",
      effectLive: "Live-Effekt · wird nach {s} s ohne Aktivität gebacken",
      effectUnavailable: "Effekte konnten nicht gebacken werden — die Originaldatei wird abgespielt",
      compressor: "Kompressor", compressorEnable: "Kompressor aktivieren",
      compressorHint: "Verringert den Dynamikumfang: Pegel über der Schwelle werden im eingestellten Verhältnis abgesenkt. Attack und Release steuern die Reaktionsgeschwindigkeit, das Knie den Übergang an der Schwelle und Make-up gleicht den Lautstärkeverlust aus.",
      compressorThreshold: "Schwelle", compressorRatio: "Verhältnis", compressorAttack: "Attack",
      compressorRelease: "Release", compressorKnee: "Knie", compressorMakeup: "Make-up",
      distortion: "Verzerrung", distortionEnable: "Verzerrung aktivieren",
      distortionHint: "Nichtlineare Formung mit einem sanften Tonfilter nach der Wellenformung.",
      drive: "Antrieb", tone: "Ton", mix: "Mix",
      saturation: "Sättigung", saturationEnable: "Sättigung aktivieren",
      saturationHint: "Sanfte analoge Sättigung: warme Oberwellen und Band-/Röhrencharakter ohne harten Overdrive.",
      phaser: "Phaser", phaserEnable: "Phaser aktivieren",
      phaserHint: "Eine Kaskade von Allpass-Filtern mit LFO erzeugt ein kreisendes, fegendes Spektrum.",
      tremolo: "Tremolo", tremoloEnable: "Tremolo aktivieren",
      tremoloHint: "Regelmäßige Amplitudenmodulation: pulsierende Lautstärke nach LFO-Rate und -Tiefe.",
      vibrato: "Vibrato", vibratoEnable: "Vibrato aktivieren",
      vibratoHint: "Regelmäßige Tonhöhenmodulation durch eine kleine modulierte Verzögerung — ein schwankender, atmender Ton.",
      ringmod: "Ringmodulator", ringmodEnable: "Ringmodulator aktivieren",
      ringmodHint: "Die Multiplikation des Signals mit einem Trägeroszillator erzeugt metallische, dissonante Klangfarben.",
      rateHz: "LFO-Rate", carrierFreq: "Trägerfrequenz",
      chorus: "Chorus", chorusEnable: "Chorus aktivieren",
      chorusHint: "Modulierte Verzögerung erzeugt einen Chor-/Bandvibrato-Effekt.",
      rate: "LFO-Rate", depth: "Tiefe",
      flanger: "Flanger", flangerEnable: "Flanger aktivieren",
      flangerHint: "Eine kurze modulierte Verzögerung mit Rückkopplung erzeugt einen metallischen Sweep und ein wanderndes Spektrum.",
      delay: "Delay", delayEnable: "Delay aktivieren",
      delayHint: "Abklingende Wiederholungen: Verzögerungszeit, Rückkopplung und Mix mit dem Original.",
      delayTime: "Zeit", feedback: "Rückkopplung",
      reverb: "Reverb", reverbEnable: "Reverb aktivieren",
      reverbHint: "Synthetische Impulsantwort mit einstellbarer Nachhallzeit.",
      decay: "Abklingen",
      fxCanvasCompressorHint: "Waagerecht — Schwelle, senkrecht — Kompressionsverhältnis.",
      fxCanvasDistortionHint: "Waagerecht — Ton, senkrecht — Antrieb.",
      fxCanvasSaturationHint: "Waagerecht — Ton, senkrecht — Wärme.",
      fxCanvasPhaserHint: "Waagerecht — LFO-Rate, senkrecht — Tiefe.",
      fxCanvasTremoloHint: "Waagerecht — LFO-Rate, senkrecht — Tiefe.",
      fxCanvasVibratoHint: "Waagerecht — LFO-Rate, senkrecht — Tiefe.",
      fxCanvasRingmodHint: "Waagerecht — Trägerfrequenz, senkrecht — Tiefe.",
      fxCanvasChorusHint: "Waagerecht — LFO-Rate, senkrecht — Tiefe.",
      fxCanvasFlangerHint: "Waagerecht — LFO-Rate, senkrecht — Tiefe.",
      fxCanvasDelayHint: "Waagerecht — Verzögerungszeit, senkrecht — Rückkopplung.",
      fxCanvasReverbHint: "Waagerecht — Abklingen, senkrecht — Mix.",
      eqAdd: "Filter hinzufügen",
      eqReset: "Equalizer zurücksetzen",
      eqFreq: "Frequenz", eqGain: "Verstärkung", eqQ: "Q", eqType: "Typ", eqRemove: "Entfernen",
      off: "aus", ms: "ms", s: "s", db: "dB",
      playNext: "Als Nächstes spielen: {title}", removeQueue: "Aus der Warteschlange entfernen: {title}",
    },
  };
  const initialLanguage = document.documentElement.lang;
  P.playerLanguage = ["en", "et", "de", "myv", "ru"].includes(initialLanguage) ? initialLanguage : "en";

  P.BAR_HTML = `
<div class="player-bar" id="playerBar" hidden>
  <button class="player-drawer-handle" id="playerDrawerHandle" type="button" aria-label="${P.pt("expand")}" title="${P.pt("expand")}" data-player-i18n-aria-label="expand" data-player-i18n-title="expand">
    <span class="player-drawer-grip" aria-hidden="true"></span>
    <span class="player-drawer-meta">
      <img id="playerCollapsedCover" class="player-collapsed-cover" alt="" hidden>
      <span id="playerCollapsedLetter" class="player-collapsed-letter" aria-hidden="true">♪</span>
      <span class="player-collapsed-title" id="playerCollapsedTitle">${P.pt("nothingPlaying")}</span>
    </span>
    <svg class="player-drawer-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M7.4 15 6 13.6 12 7.6l6 6L16.6 15 12 10.4z"/></svg>
  </button>
  <div class="player-queue" id="playerQueuePanel" hidden role="dialog" aria-modal="true" aria-labelledby="playerQueueTitle">
    <div class="player-queue-head">
      <strong id="playerQueueTitle" data-player-i18n="queue">${P.pt("queue")}</strong>
      <div class="player-queue-actions">
        <button type="button" id="playerQueueClear" class="player-queue-text-btn" data-player-i18n="clearQueue">${P.pt("clearQueue")}</button>
        <button class="player-btn player-queue-close" id="playerQueueClose" type="button" aria-label="${P.pt("closeQueue")}" data-player-i18n-aria-label="closeQueue">×</button>
      </div>
    </div>
    <ol class="player-queue-list" id="playerQueueList"></ol>
    <p class="player-queue-empty" id="playerQueueEmpty" data-player-i18n="queueEmpty">${P.pt("queueEmpty")}</p>
  </div>
  <div class="player-inner">
    <div class="player-now">
      <button class="player-cover" id="playerCoverButton" type="button" aria-label="${typeof window.zqwyT === "function" ? window.zqwyT("musicOpenCover") : "Открыть обложку на весь экран"}" data-i18n-aria-label="musicOpenCover" title="${typeof window.zqwyT === "function" ? window.zqwyT("musicOpenCover") : "Открыть обложку на весь экран"}" data-i18n-title="musicOpenCover">
        <img id="playerCover" alt="" hidden>
        <span class="player-cover-letter" id="playerCoverLetter" aria-hidden="true">♪</span>
      </button>
      <div class="player-text">
        <a class="player-title" id="playerTitle">${P.pt("nothingPlaying")}</a>
        <a class="player-album" id="playerAlbum"></a>
      </div>
    </div>

    <div class="player-controls">
      <button class="player-btn player-prev" id="playerPrev" type="button" aria-label="${P.pt("prev")}" data-player-i18n-aria-label="prev">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5h2v14H6zM20 5v14L9 12z"/></svg>
      </button>
      <button class="player-btn player-play" id="playerPlay" type="button" aria-label="${P.pt("play")}" data-player-i18n-aria-label="play">
        <svg class="icon-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>
        <svg class="icon-pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>
      </button>
      <button class="player-btn player-next" id="playerNext" type="button" aria-label="${P.pt("next")}" data-player-i18n-aria-label="next">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 5h2v14h-2zM4 5v14l11-7z"/></svg>
      </button>
    </div>

    <div class="player-seek">
      <span class="player-time" id="playerCurrent">0:00</span>
      <input class="player-range player-progress" id="playerSeek" type="range" min="0" max="1000" step="1" value="0" aria-label="${P.pt("position")}" data-player-i18n-aria-label="position">
      <div class="player-waveform-stack">
        <div class="player-waveform" id="playerWaveform" hidden></div>
        <p class="fx-render-status" data-fx-status hidden>${P.pt("effectReady")}</p>
      </div>
      <!-- Howler has no controls of its own, so its live analyser uses this
           slot next to the native seek bar / waveform. -->
      <div class="player-engine-ui" id="playerEngineUi" hidden>
        <div class="engine-ui-view" data-engine-view="howler" hidden>
          <canvas class="lab-analyser" id="labAnalyser" width="640" height="56" aria-hidden="true"></canvas>
          <span class="lab-analyser-level" id="labAnalyserLevel">0%</span>
        </div>
      </div>
      <span class="player-time" id="playerDuration">0:00</span>
    </div>

    <div class="player-tools">
    <div class="player-extra">
      <button class="player-btn player-queue-toggle" id="playerQueueToggle" type="button" aria-label="${P.pt("queue")}" aria-expanded="false" aria-controls="playerQueuePanel" title="${P.pt("queue")}" data-player-i18n-aria-label="queue" data-player-i18n-title="queue">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h11v2H4zM4 11h11v2H4zM4 16h7v2H4zM17 8l5 4-5 4V8z"/></svg>
        <span class="player-queue-count" id="playerQueueCount" hidden>0</span>
      </button>
      <button class="player-btn player-toggle" id="playerShuffle" type="button" aria-label="${P.pt("shuffleOff")}" aria-pressed="false" data-player-i18n-aria-label="shuffleOff">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.6 9.2 5.4 4 4 5.4l5.2 5.2 1.4-1.4zm3.8-5.2 2 2L4.1 18.6 5.5 20 17.9 7.7l2 2V4h-5.5zm-.3 9.4-1.4 1.4 3.1 3.1-3.1 3.1 1.4 1.4 3.1-3.1V20H20v-4h-2.8l-3.1-3.1z"/></svg>
      </button>
      <button class="player-btn player-toggle" id="playerRepeat" type="button" aria-label="${P.pt("repeatOff")}" aria-pressed="false" data-player-i18n-aria-label="repeatOff">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z"/></svg>
        <span class="player-repeat-one" aria-hidden="true">1</span>
      </button>
      <button class="player-btn player-fx-toggle" id="playerFxToggle" type="button" aria-label="${P.pt("fxChainDisable")}" aria-pressed="true" title="${P.pt("fxChainDisable")}" data-player-i18n-aria-label="fxChainDisable" data-player-i18n-title="fxChainDisable">
        <span class="player-fx-label" aria-hidden="true">fx</span>
      </button>
      <button class="player-btn player-mute" id="playerMute" type="button" aria-label="${P.pt("muteOff")}" data-player-i18n-aria-label="muteOff">
        <svg class="icon-volume" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4zm12.5 3a4.5 4.5 0 0 1-2.5 4v-8a4.5 4.5 0 0 1 2.5 4z"/></svg>
        <svg class="icon-muted" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4zm12.6 1.1 1.4-1.4 4.4 4.4-1.4 1.4-4.4-4.4zm5.8 0-4.4 4.4-1.4-1.4 4.4-4.4 1.4 1.4z"/></svg>
      </button>
      <input class="player-range player-volume" id="playerVolume" type="range" min="0" max="1" step="0.01" value="1" aria-label="${P.pt("volume")}" data-player-i18n-aria-label="volume">
      <button class="player-btn player-pin-toggle" id="playerPinToggle" type="button" aria-label="${P.pt("pin")}" aria-pressed="false" title="${P.pt("pin")}" data-player-i18n-aria-label="pin" data-player-i18n-title="pin">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4 10 8V13l-3 3v1h4.5L12 21h1l.5-4H18v-1l-3-3V8l-4-4z"/></svg>
      </button>
      <button class="player-btn player-settings-toggle" id="playerSettingsToggle" type="button" aria-label="${P.pt("settings")}" aria-expanded="false" aria-controls="playerSettings" data-player-i18n-aria-label="settings">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.14 12.94a7.6 7.6 0 0 0 .05-1.88l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.6-.22l-2.39.96a7.3 7.3 0 0 0-1.63-.94l-.36-2.54a.5.5 0 0 0-.5-.42h-3.84a.5.5 0 0 0-.5.42l-.36 2.54a7.3 7.3 0 0 0-1.63.94l-2.39-.96a.5.5 0 0 0-.6.22L2.7 8.84a.5.5 0 0 0 .12.64l2.03 1.58a7.6 7.6 0 0 0 0 1.88L2.82 14.5a.5.5 0 0 0-.12.64l1.92 3.32a.5.5 0 0 0 .6.22l2.39-.96a7.3 7.3 0 0 0 1.63.94l.36 2.54a.5.5 0 0 0 .5.42h3.84a.5.5 0 0 0 .5-.42l.36-2.54a7.3 7.3 0 0 0 1.63-.94l2.39.96a.5.5 0 0 0 .6-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.58zM12 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z"/></svg>
      </button>
    </div>

    <button class="player-btn player-collapse-toggle" id="playerCollapseToggle" type="button" aria-label="${P.pt("collapse")}" aria-expanded="true" aria-controls="playerBar" title="${P.pt("collapse")}" data-player-i18n-aria-label="collapse" data-player-i18n-title="collapse">
      <svg class="icon-collapse" viewBox="0 0 24 24" aria-hidden="true"><path d="M7.4 9 6 10.4 12 16.4l6-6L16.6 9 12 13.6z"/></svg>
      <svg class="icon-expand" viewBox="0 0 24 24" aria-hidden="true"><path d="M7.4 15 6 13.6 12 7.6l6 6L16.6 15 12 10.4z"/></svg>
    </button>
    <button class="player-btn player-close" id="playerClose" type="button" aria-label="${P.pt("close")}" data-player-i18n-aria-label="close">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.4 5 5 6.4 10.6 12 5 17.6 6.4 19l5.6-5.6 5.6 5.6 1.4-1.4L13.4 12 19 6.4 17.6 5 12 10.6z"/></svg>
    </button>
    </div>

    <!-- Loading state sits over the seek/waveform row in every engine, so the
         percentage is visible even when a library renders its own controls. -->
    <div class="player-loading" id="playerLoading" hidden role="status" aria-live="polite">
      <span class="player-loading-ring" aria-hidden="true"></span>
      <span class="player-loading-text" id="playerLoadingText">${P.pt("loading")}</span>
      <span class="player-loading-percent" id="playerLoadingPercent">0%</span>
      <span class="player-loading-track" aria-hidden="true">
        <span class="player-loading-fill" id="playerLoadingFill"></span>
      </span>
    </div>
  </div>

  <div class="player-settings" id="playerSettings" role="dialog" aria-labelledby="playerSettingsTitle" hidden>
    <div class="player-settings-head">
      <strong id="playerSettingsTitle" data-player-i18n="settings">${P.pt("settings")}</strong>
      <button class="player-btn player-settings-close" id="playerSettingsClose" type="button" aria-label="${P.pt("closeSettings")}" data-player-i18n-aria-label="closeSettings">×</button>
    </div>
    <div class="player-settings-mount" data-player-settings-mount></div>
  </div>



  <audio id="audio" preload="metadata"></audio>
  <!-- Warms the HTTP cache for the upcoming track. It never plays and never
       touches the shared audio element (Web Audio needs one source per node). -->
  <audio id="preloadAudio" preload="auto" aria-hidden="true" tabindex="-1"></audio>
</div>`;

  P.$ = (id) => document.getElementById(id);

  P.PLAYBACK_RATE_MIN = 0.1;
  P.PLAYBACK_RATE_MAX = 10;
  P.PLAYBACK_RATE_STEP = 0.05;
  P.PLAYBACK_RATE_MODES = [
    { id: "normal", rate: 1, preservePitch: true },
    { id: "slow025", rate: 0.25, preservePitch: true },
    { id: "slow05", rate: 0.5, preservePitch: true },
    { id: "slow075", rate: 0.75, preservePitch: true },
    { id: "fast125", rate: 1.25, preservePitch: true },
    { id: "fast15", rate: 1.5, preservePitch: true },
    { id: "fast2", rate: 2, preservePitch: true },
    { id: "fast3", rate: 3, preservePitch: true },
  ];
  P.PLAYBACK_PITCH_MODES = [
    { id: "preserve", preservePitch: true, labelKey: "pitchPreserve" },
    { id: "vinyl", preservePitch: false, labelKey: "pitchVinyl" },
    { id: "tape", preservePitch: true, labelKey: "pitchTape" }, // UI mode; browser fallback uses preservePitch
  ];
  P.EQ_MIN_GAIN = -36;
  P.EQ_MAX_GAIN = 36;
  P.EQ_MIN_FREQ = 31;
  P.EQ_MAX_FREQ = 16000;
  P.EQ_MIN_Q = 0.4;
  P.EQ_MAX_Q = 18;
  P.DEFAULT_EQ_FILTERS = [
    { id: "low", type: "lowshelf", freq: 120, gain: 0, q: 0.7, enabled: true },
    { id: "mid", type: "peaking", freq: 1000, gain: 0, q: 1, enabled: true },
    { id: "high", type: "highshelf", freq: 8000, gain: 0, q: 0.7, enabled: true },
  ];
  P.FX_RANGES = {
    compressorThreshold: { min: -60, max: 0, step: 1, fallback: -24 },
    compressorRatio: { min: 1, max: 20, step: 0.1, fallback: 4 },
    compressorAttack: { min: 0.001, max: 0.3, step: 0.001, fallback: 0.01 },
    compressorRelease: { min: 0.02, max: 1, step: 0.01, fallback: 0.25 },
    compressorKnee: { min: 0, max: 40, step: 1, fallback: 12 },
    compressorMakeup: { min: 0, max: 24, step: 0.5, fallback: 0 },
    compressorMix: { min: 0, max: 1, step: 0.01, fallback: 1 },
    distortionDrive: { min: 0, max: 1, step: 0.01, fallback: 0.35 },
    distortionTone: { min: 0, max: 1, step: 0.01, fallback: 0.55 },
    distortionMix: { min: 0, max: 1, step: 0.01, fallback: 0.35 },
    saturationDrive: { min: 0, max: 1, step: 0.01, fallback: 0.3 },
    saturationTone: { min: 0, max: 1, step: 0.01, fallback: 0.7 },
    saturationMix: { min: 0, max: 1, step: 0.01, fallback: 0.35 },
    phaserRate: { min: 0.05, max: 5, step: 0.05, fallback: 0.8 },
    phaserDepth: { min: 0, max: 1, step: 0.01, fallback: 0.5 },
    phaserFeedback: { min: 0, max: 0.85, step: 0.01, fallback: 0.2 },
    phaserMix: { min: 0, max: 1, step: 0.01, fallback: 0.35 },
    tremoloRate: { min: 0.1, max: 12, step: 0.1, fallback: 4 },
    tremoloDepth: { min: 0, max: 1, step: 0.01, fallback: 0.5 },
    tremoloMix: { min: 0, max: 1, step: 0.01, fallback: 0.6 },
    vibratoRate: { min: 0.1, max: 8, step: 0.05, fallback: 5 },
    vibratoDepth: { min: 0, max: 1, step: 0.01, fallback: 0.2 },
    vibratoMix: { min: 0, max: 1, step: 0.01, fallback: 0.5 },
    ringmodFreq: { min: 20, max: 2000, step: 1, fallback: 440 },
    ringmodDepth: { min: 0, max: 1, step: 0.01, fallback: 0.5 },
    ringmodMix: { min: 0, max: 1, step: 0.01, fallback: 0.35 },
    chorusRate: { min: 0.1, max: 5, step: 0.05, fallback: 0.8 },
    chorusDepth: { min: 0, max: 1, step: 0.01, fallback: 0.4 },
    chorusMix: { min: 0, max: 1, step: 0.01, fallback: 0.35 },
    flangerRate: { min: 0.05, max: 4, step: 0.05, fallback: 0.35 },
    flangerDepth: { min: 0, max: 1, step: 0.01, fallback: 0.55 },
    flangerMix: { min: 0, max: 1, step: 0.01, fallback: 0.35 },
    delayTime: { min: 0.05, max: 0.9, step: 0.01, fallback: 0.28 },
    delayFeedback: { min: 0, max: 0.85, step: 0.01, fallback: 0.35 },
    delayMix: { min: 0, max: 1, step: 0.01, fallback: 0.3 },
    reverbDecay: { min: 0.4, max: 4, step: 0.1, fallback: 2.2 },
    reverbMix: { min: 0, max: 1, step: 0.01, fallback: 0.3 },
  };
  P.FX_KINDS = [
    "compressor", "distortion", "saturation", "phaser", "tremolo", "vibrato", "ringmod",
    "chorus", "flanger", "delay", "reverb",
  ];
  P.FX_NOTES_URL = P.SITE_ROOT ? new URL("modules/wiki/zqwy/music-effects.html", P.SITE_ROOT).href : "../wiki/zqwy/music-effects.html";
  P.SHARE_KEYS = [
    "engine", "format", "autoNext", "rememberPosition", "crossfade",
    "fadeOutMs", "fadeInMs", "fadeOutEnabled", "fadeInEnabled",
    "skipIntro", "silenceDb", "introMaxSec",
    "playbackRate", "playbackMode", "pitchMode",
    "fxChainEnabled", "eqEnabled", "eqFilters", "limiterEnabled", "limiterMode", "fxBakeDelayMs",
    ...P.FX_KINDS.map((kind) => `${kind}Enabled`),
    ...Object.keys(P.FX_RANGES),
  ];
  // Remix presets capture only the sound-processing chain, so they can be
  // applied to any track without changing playback engine, speed or queue.
  P.REMIX_PRESET_KEYS = [
    "fxChainEnabled", "eqEnabled", "eqFilters", "limiterEnabled", "limiterMode",
    ...P.FX_KINDS.map((kind) => `${kind}Enabled`),
    ...Object.keys(P.FX_RANGES),
  ];

  P.listeners = new Map();
  P.playerPointerInside = false;
  P.autoCollapseTimer = 0;
  P.state = {
    context: null,   // { albumId, title, cover, tracks: [{ title, path }] }
    current: null,   // { albumId, index, title, path, cover }
    time: 0,
    volume: 1,
    muted: false,
    shuffle: false,
    repeat: "off",
    engine: P.DEFAULT_ENGINE,
    engineExplicit: false, // true only after the visitor picks an engine manually
    format: "opus",
    autoNext: true,
    rememberPosition: true,
    crossfade: true,          // overlap the outgoing and incoming tracks
    fadeOutMs: P.DEFAULT_FADE_OUT_MS,
    fadeInMs: P.DEFAULT_FADE_IN_MS,
    fadeOutEnabled: true,     // outgoing track fade envelope
    fadeInEnabled: true,      // incoming track fade envelope
    skipIntro: false,         // skip detected initial silence on a fresh track
    silenceDb: P.DEFAULT_SILENCE_DB,
    introMaxSec: P.DEFAULT_INTRO_MAX_SEC,
    playbackRate: 1,
    preservePitch: true,
    playbackMode: "normal",
    pitchMode: "preserve",
    fxChainEnabled: true,
    eqEnabled: false,
    eqFilters: P.DEFAULT_EQ_FILTERS.map((f) => ({ ...f })),
    limiterEnabled: true,
    limiterMode: "dbfs",
    playerPinned: false,
    compressorEnabled: false,
    compressorThreshold: P.FX_RANGES.compressorThreshold.fallback,
    compressorRatio: P.FX_RANGES.compressorRatio.fallback,
    compressorAttack: P.FX_RANGES.compressorAttack.fallback,
    compressorRelease: P.FX_RANGES.compressorRelease.fallback,
    compressorKnee: P.FX_RANGES.compressorKnee.fallback,
    compressorMakeup: P.FX_RANGES.compressorMakeup.fallback,
    compressorMix: P.FX_RANGES.compressorMix.fallback,
    distortionEnabled: false,
    distortionDrive: P.FX_RANGES.distortionDrive.fallback,
    distortionTone: P.FX_RANGES.distortionTone.fallback,
    distortionMix: P.FX_RANGES.distortionMix.fallback,
    saturationEnabled: false,
    saturationDrive: P.FX_RANGES.saturationDrive.fallback,
    saturationTone: P.FX_RANGES.saturationTone.fallback,
    saturationMix: P.FX_RANGES.saturationMix.fallback,
    phaserEnabled: false,
    phaserRate: P.FX_RANGES.phaserRate.fallback,
    phaserDepth: P.FX_RANGES.phaserDepth.fallback,
    phaserFeedback: P.FX_RANGES.phaserFeedback.fallback,
    phaserMix: P.FX_RANGES.phaserMix.fallback,
    tremoloEnabled: false,
    tremoloRate: P.FX_RANGES.tremoloRate.fallback,
    tremoloDepth: P.FX_RANGES.tremoloDepth.fallback,
    tremoloMix: P.FX_RANGES.tremoloMix.fallback,
    vibratoEnabled: false,
    vibratoRate: P.FX_RANGES.vibratoRate.fallback,
    vibratoDepth: P.FX_RANGES.vibratoDepth.fallback,
    vibratoMix: P.FX_RANGES.vibratoMix.fallback,
    ringmodEnabled: false,
    ringmodFreq: P.FX_RANGES.ringmodFreq.fallback,
    ringmodDepth: P.FX_RANGES.ringmodDepth.fallback,
    ringmodMix: P.FX_RANGES.ringmodMix.fallback,
    chorusEnabled: false,
    chorusRate: P.FX_RANGES.chorusRate.fallback,
    chorusDepth: P.FX_RANGES.chorusDepth.fallback,
    chorusMix: P.FX_RANGES.chorusMix.fallback,
    flangerEnabled: false,
    flangerRate: P.FX_RANGES.flangerRate.fallback,
    flangerDepth: P.FX_RANGES.flangerDepth.fallback,
    flangerMix: P.FX_RANGES.flangerMix.fallback,
    delayEnabled: false,
    delayTime: P.FX_RANGES.delayTime.fallback,
    delayFeedback: P.FX_RANGES.delayFeedback.fallback,
    delayMix: P.FX_RANGES.delayMix.fallback,
    reverbEnabled: false,
    reverbDecay: P.FX_RANGES.reverbDecay.fallback,
    reverbMix: P.FX_RANGES.reverbMix.fallback,
    fxBakeDelayMs: P.DEFAULT_FX_BAKE_DELAY_MS,
    remixFormat: "wav",
    queue: [],   // upcoming tracks added from the music catalog
  };

  P.waveSurfer = null;
  P.peaks = null;
  P.howl = null;
  P.waviz = null;
  P.wavizCanvas = null;
  P.wavizPlayHandler = null;
  P.wavizPauseHandler = null;
  P.audioContext = null;
  P.mediaSourceNode = null;
  P.mainGainNode = null;
  P.eqInputNode = null;
  P.eqFilters = [];
  // Effects are offline-rendered into WAV blobs. Caches are keyed by the
  // original track URL; the rendered URL is only used while its settings key
  // still matches, so a half-finished render can never reach playback.
  P.decodedTrackCache = new Map();
  P.renderedTrackCache = new Map();
  P.renderRequests = new Map();
  P.MAX_DECODED_TRACKS = 4;
  P.MAX_RENDERED_TRACKS = 6;
  P.decodeContext = null;
  P.programLocked = false;   // radio owns the program: no manual track changes
  P.loadedRemixUrl = "";     // object URL of an imported remix, revoked on replace
  P.remixMessageTimer = 0;
  P.fxRenderTimer = 0;
  P.fxRenderToken = 0;
  P.fxRenderDeadline = 0;
  P.fxRenderFailed = false;
  P.fxStatusTick = 0;
  P.liveFxInputNode = null;
  P.liveFxOutputNode = null;
  P.liveFxOscillators = [];
  P.liveFxSignature = "";
  P.restoring = false;
  P.loadToken = 0;
  // The URL passed to loadEngine for the current <audio> source. Engines such
  // as WaveSurfer fetch the file and hand <audio> their own blob URL, so
  // audio.src alone cannot tell a baked render from the original track.
  P.currentAudioUrl = "";
  P.masterOutputNode = null;
  P.limiterNode = null;
  P.limiterInputNode = null;
  P.limiterOutputNode = null;
  P.limiterChainNodes = [];
  P.limiterEnabled = true;
  P.limiterMeterNode = null;
  P.limiterMeterRaf = 0;
  P.limiterPeak = 0;
  P.limiterPeakHold = 0;
  P.limiterPeakHoldAt = 0;
  P.pendingStart = null;
  P.pendingAutoplay = false;
  // Intro analysis is cached per URL + threshold so scrubbing back and
  // replaying a track never decodes the same file twice.
  P.introCache = new Map();
  P.introToken = 0;
  P.introUserSeeked = false;
  P.saveTimer = 0;
  P.hideTimer = 0;
  P.settingsTimer = 0;
  P.queueTimer = 0;
  P.loadHideTimer = 0;
  P.loadFallbackTimer = 0;
  P.loadingPhase = "download";
  P.preloadTimer = 0;
  P.preloadUrl = "";
  P.shufflePick = null;
  P.scriptPromise = null;
  P.peaksScriptPromise = null;
  P.howlerScriptPromise = null;
  P.wavizScriptPromise = null;
  P.labRaf = 0;
  P.labNode = null;
  P.labGain = null;
  P.activeFades = new Set(); // temporary <audio> elements fading out after a track switch
  P.incomingFadeToken = 0;     // invalidates an older anti-click ramp on rapid switches
  P.incomingFadeActive = 0;

  /* ---------- engine-owned UI inside the player ----------
   * Howler has no DOM UI of its own, so its live analyser occupies the same
   * seek row as WaveSurfer's waveform — never a second floating interface.
   */

  P.ENGINE_UI = new Set(["howler"]);

  P.shareStatusTimers = new WeakMap();

  P.RECORDER_MIMES = {
    mp3: ["audio/mpeg", "audio/webm;codecs=mp3"],
    opus: ["audio/ogg;codecs=opus", "audio/opus", "audio/webm;codecs=opus"],
    ogg: ["audio/ogg;codecs=opus", "audio/ogg;codecs=vorbis", "audio/ogg"],
  };

  P.fadeDrag = { type: null, pointerId: null, offsetIn: 0, offsetOut: 0 };

  P.eqDrag = { index: -1, pointerId: null };

  // Expanded effect cards are remembered for the current visit only. The
  // settings form is rebuilt on language changes, so the DOM alone cannot keep
  // the disclosure state.
  P.fxExpanded = new Set();
  P.fxSectionExpanded = true;

  P.fxDrag = { kind: null, pointerId: null };}

// These elements exist only after the player markup is injected.
export function initDom(P) {

  P.audio = P.$("audio");
  P.preloadAudio = P.$("preloadAudio");
  P.loadingEl = P.$("playerLoading");
  P.loadingPercentEl = P.$("playerLoadingPercent");
  P.loadingFillEl = P.$("playerLoadingFill");
  P.loadingTextEl = P.$("playerLoadingText");
  P.bar = P.$("playerBar");
  P.seek = P.$("playerSeek");
  P.waveform = P.$("playerWaveform");
  P.volume = P.$("playerVolume");
  P.settingsPanel = P.$("playerSettings");
  P.queuePanel = P.$("playerQueuePanel");
  P.settingsToggle = P.$("playerSettingsToggle");
  P.queueToggle = P.$("playerQueueToggle");
  P.engineUi = P.$("playerEngineUi");}
