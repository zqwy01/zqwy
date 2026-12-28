/* КЕРН · ДЕВЯТЬ СНОВ — story bible, chapters, runes and endings.
   Pure data. The engine reads this file and never hard-codes story text. */
(function () {
  'use strict';

  const TRACK_BASE = '../../../../src/tracks/the_remaining_one/tracks/';

  // Track metadata is provided by the data repo / local content setup.
  const TRACKS = [];

  // Nine ogham trees. `strokes` draws the authentic notch pattern: side is
  // right / left / cross / slant, count is how many notches.
  const RUNES = {
    beith: {
      id: 'beith', name: 'БЕЙТ', tree: 'БЕРЁЗА', meaning: 'НАЧАЛО',
      color: '#fafbf3', strokes: { side: 'right', count: 1 },
      line: 'Белая кора помнит первый шаг.'
    },
    luis: {
      id: 'luis', name: 'ЛУИС', tree: 'РЯБИНА', meaning: 'ОГОНЬ',
      color: '#ff8a3d', strokes: { side: 'right', count: 2 },
      line: 'Красные ягоды горчат и светятся в темноте.'
    },
    fern: {
      id: 'fern', name: 'ФЕРН', tree: 'ОЛЬХА', meaning: 'КОРЕНЬ',
      color: '#9fc07a', strokes: { side: 'right', count: 3 },
      line: 'Ольха держит берег, даже когда вода уходит.'
    },
    saille: {
      id: 'saille', name: 'САЙЛЛЕ', tree: 'ИВА', meaning: 'ПАМЯТЬ',
      color: '#9ed8c4', strokes: { side: 'right', count: 4 },
      line: 'Ива помнит воду, даже когда воды нет.'
    },
    nuin: {
      id: 'nuin', name: 'НУИН', tree: 'ЯСЕНЬ', meaning: 'СВЯЗЬ',
      color: '#f0d878', strokes: { side: 'right', count: 5 },
      line: 'Ясень соединяет берег, небо и всё, что между ними.'
    },
    iodhadh: {
      id: 'iodhadh', name: 'ИОДХАД', tree: 'ТИС', meaning: 'ВЕЧНОСТЬ',
      color: '#7fd4b0', strokes: { side: 'cross', count: 4 },
      line: 'Тис не стареет. Он просто ждёт.'
    },
    duir: {
      id: 'duir', name: 'ДУИР', tree: 'ДУБ', meaning: 'ДВЕРЬ',
      color: '#d7be4e', strokes: { side: 'left', count: 2 },
      line: 'Дуб — дверь, через которую стучит жизнь.'
    },
    straif: {
      id: 'straif', name: 'СТРАЙФ', tree: 'ТЕРН', meaning: 'ТАЙНА',
      color: '#d4553a', strokes: { side: 'slant', count: 3 },
      line: 'Терн хранит то, что нельзя показать.'
    },
    eadhadh: {
      id: 'eadhadh', name: 'ЭАДАД', tree: 'ОСИНА', meaning: 'СТРАХ',
      color: '#cfc9b4', strokes: { side: 'cross', count: 3 },
      line: 'Осина дрожит, потому что слышит ветер раньше всех.'
    }
  };

  const RUNE_ORDER = ['beith', 'luis', 'fern', 'saille', 'nuin', 'iodhadh', 'duir', 'straif', 'eadhadh'];

  const STRANDS = {
    mercy: {
      id: 'mercy', name: 'МИЛОСТЬ', color: '#ff8a3d',
      short: 'отпускать',
      line: 'Мир, который умеет отпускать.'
    },
    memory: {
      id: 'memory', name: 'ПАМЯТЬ', color: '#f0d878',
      short: 'помнить',
      line: 'Мир, который умеет помнить.'
    },
    silence: {
      id: 'silence', name: 'ТИШИНА', color: '#9ed8c4',
      short: 'молчать',
      line: 'Мир, который умеет молчать.'
    }
  };

  const PROLOGUE = [
    {
      kicker: 'ПРОЛОГ · СОН ПЕРЕД СНОМ',
      text: 'Мир, в котором ты живёшь, — это сон.\n\nНе метафора. Сон рогатого бога Бруга, который уснул, когда мир был ещё молод, и с тех пор не просыпался. Его дыхание — приливы. Его сердцебиение — времена года. Его сны — всё, что ты видишь.'
    },
    {
      kicker: 'ПРОЛОГ · КЕРН',
      text: 'Ты — Керн, последний из Рогатых.\n\nТы не помнишь, как родился. Ты помнишь только, как бог смотрел на тебя из своей глубины и просил не уходить. Ты носишь его лицо, его рога и его долг: держать сон, пока он сам не решит проснуться.'
    },
    {
      kicker: 'ПРОЛОГ · СЕРАЯ ТИШИНА',
      text: 'Серая Тишина идёт по краю сна.\n\nОна не убивает. Она забывает. Там, где она прошла, вещи становятся гладкими и безымянными: дома без дверей, лица без глаз, слова без звука. Её ведёт Мара-ан-Туат — та, что когда-то была последней архидруидкой.'
    },
    {
      kicker: 'ПРОЛОГ · ДЕВЯТЬ УЗЛОВ',
      text: 'Девять узлов держат сон.\n\nВ каждом — три эха и одно имя. Назови их — и реши, как этот сон будет жить дальше. Милостью, памятью или тишиной. Девять решений сложатся в одно. Последнее имя ты произнесёшь сам.'
    }
  ];

  const CHAPTERS = [];

  window.TRO = {
    TRACKS,
    RUNES,
    RUNE_ORDER,
    STRANDS,
    PROLOGUE,
    CHAPTERS,
    LORE,
    ENDINGS,
    ABOUT
  };
})();
