/** German wording of the interface. The English file must offer the same entries. */
import type { Mode } from '../../shared/schema';

/** A line of text in which one part (a name or a number) is emphasised. */
export interface StatusLine {
  before: string;
  strong: string;
  after: string;
}

const gifts = (n: number): string => (n === 1 ? '1 Geschenk' : `${n} Geschenke`);

export const de = {
  /** name of the other language, in that language */
  switchTo: 'English',
  titles: { display: 'Türchen-Auslosung', remote: 'Türchen-Fernbedienung' },

  common: {
    someone: 'Jemand',
    cancel: 'Abbrechen',
    close: 'Schließen',
    next: 'Weiter',
    calendar: 'Kalender',
    players: 'Mitspieler',
    remote: 'Fernbedienung',
    randomDoor: 'Zufälliges Türchen',
    undo: 'Rückgängig',
    newCalendar: 'Neuer Kalender',
    viewCalendar: 'Kalender ansehen',
    laptopOffline: 'Der Laptop ist gerade nicht erreichbar.',
    /** the person drawn is not in the room, the door is drawn again */
    pass: 'Aussetzen',
    pause: 'Pause',
    resume: 'Weiter spielen',
    /** the choice between doors and race, free draw and rounds */
    gameMode: 'Spielart',
    startRace: 'Rennen starten',
  },

  game: {
    doorLabel: (door: number): string => `Türchen ${door}`,
    doorOpened: (door: number, name: string): string => `Türchen ${door}, geöffnet: ${name}`,
    opening: (door: number): string => `Türchen ${door} geht auf …`,
    allUnwrapped: 'Alle Geschenke sind ausgepackt',
    firstDoor: 'Wer öffnet das erste Türchen?',
    chooses: (name: string): StatusLine => ({
      before: '',
      strong: name,
      after: ' wählt das nächste Türchen',
    }),
    typed: (digits: string): StatusLine => ({
      before: 'Türchen ',
      strong: digits,
      after: ' – mit Enter öffnen',
    }),
    remaining: (n: number): string => (n > 0 ? `noch ${n}` : 'fertig'),
    progress: (opened: number, total: number): string =>
      `${opened} von ${total} Geschenken ausgepackt`,
    unwraps: 'darf ein Geschenk auspacken',
    revealLabel: (door: number, name: string): string =>
      `Türchen ${door}: ${name} darf ein Geschenk auspacken`,
    afterwards: (remaining: number, name: string): string =>
      remaining === 0
        ? `Das war das letzte Geschenk für ${name}.`
        : remaining === 1
          ? `Danach wartet noch 1 Geschenk auf ${name}.`
          : `Danach warten noch ${remaining} Geschenke auf ${name}.`,
    unknownDoor: (door: number): string => `Türchen ${door} gibt es nicht`,
    alreadyOpen: (door: number): string => `Türchen ${door} ist schon offen`,
    noDoorOpen: 'Es ist noch kein Türchen offen',
    closedAgain: (door: number): string => `Türchen ${door} ist wieder zu`,
    newGameTitle: 'Neuen Kalender starten?',
    newGameText: 'Alle geöffneten Türchen werden wieder geschlossen.',
    merryChristmas: 'Frohe Weihnachten!',
    allUnwrappedSentence: 'Alle Geschenke sind ausgepackt.',
    /** below the number of the door, after somebody passed */
    sitsOut: (names: readonly string[]): string =>
      names.length === 1
        ? `${names[0]} setzt aus`
        : `${names.slice(0, -1).join(', ')} und ${names[names.length - 1]} setzen aus`,
    pausedText: 'Gleich geht es weiter.',
    /** somebody asked for another look in the middle of a show: it follows by itself */
    afterThisGift: 'Die Darstellung wechselt nach diesem Geschenk',
  },

  /** the choice of how the evening is played */
  mode: {
    look: 'Darstellung',
    doors: 'Türchen',
    race: 'Rentier-Rennen',
    tree: 'Unterm Baum',
    doorsText: 'Jedes Geschenk ist ein Türchen. Wer dran war, sucht das nächste aus.',
    raceText: 'Für jedes Geschenk läuft ein Rennen. Wessen Rentier gewinnt, packt aus.',
    treeText:
      'Jedes Geschenk ist ein Päckchen unter dem Baum. Wer dran war, sucht das nächste aus.',
    order: 'Reihenfolge',
    free: 'Zufall',
    rounds: 'Runden',
    freeText:
      'Frei gelost: Wer mehr Geschenke übrig hat, kommt eher dran, aber nie zweimal hintereinander.',
    roundsText:
      'Alle kommen einmal dran, bevor jemand wieder dran ist. Wer weniger ausgepackt hat, holt zuerst auf.',
    betweenGifts:
      'Alles lässt sich jederzeit ändern: die Darstellung zwischen zwei Geschenken, die Aufgabe ab dem nächsten Geschenk.',
    nowDoors: 'Weiter mit den Türchen',
    nowRace: 'Weiter mit dem Rentier-Rennen',
    nowTree: 'Weiter unter dem Baum',
    nowRounds: 'Ab jetzt in Runden',
    nowFree: 'Ab jetzt wieder frei gelost',
  },

  race: {
    track: 'Rennstrecke',
    finish: 'Ziel',
    first: 'Wer startet das erste Rennen?',
    starts: (name: string): StatusLine => ({
      before: '',
      strong: name,
      after: ' startet das nächste Rennen',
    }),
    running: 'Das Rennen läuft …',
    ready: 'Auf die Plätze …',
    set: 'Fertig …',
    go: 'Los!',
    leads: (name: string): StatusLine => ({ before: '', strong: name, after: ' liegt vorn' }),
    stumbles: (name: string): StatusLine => ({ before: '', strong: name, after: ' stolpert!' }),
    solo: (name: string): StatusLine => ({ before: '', strong: name, after: ' läuft allein' }),
    neckAndNeck: 'Kopf an Kopf!',
    wins: (name: string): StatusLine => ({ before: '', strong: name, after: ' gewinnt!' }),
    /** above the name in the large reveal, instead of the number of a door */
    gift: (number: number): string => `Geschenk ${number}`,
    revealLabel: (number: number, name: string): string =>
      `Geschenk ${number}: ${name} darf ein Geschenk auspacken`,
    undone: 'Das letzte Rennen zählt nicht',
    noneYet: 'Es ist noch kein Geschenk ausgepackt',
  },

  /** an optional question about Germany before the gift is unwrapped */
  quiz: {
    task: 'Aufgabe',
    none: 'Keine',
    question: 'Quizfrage',
    noneText: 'Wer gelost wird, packt gleich aus.',
    questionText:
      'Wer gelost wird, bekommt erst eine Frage über Deutschland. Eine richtige Antwort bringt einen Stern.',
    /** the same with questions the party uploaded itself */
    questionTextOwn:
      'Wer gelost wird, bekommt erst eine eurer eigenen Fragen. Eine richtige Antwort bringt einen Stern.',
    /** the switch below: what a wrong answer costs */
    wrongAnswer: 'Falsche Antwort',
    lenient: 'Kostet nichts',
    strict: 'Kein Geschenk',
    lenientText: 'Das Geschenk wird trotzdem ausgepackt.',
    strictText:
      'Nur wer richtig antwortet, packt aus. Bei einer falschen oder keiner Antwort bleibt das Geschenk zu, und die Person ist später noch einmal dran.',
    nowStrict: 'Ab dem nächsten Geschenk packt nur aus, wer richtig antwortet',
    nowLenient: 'Ab dem nächsten Geschenk kostet eine falsche Antwort nichts',
    /** below the name while the gift depends on the answer, and after a wrong one */
    ifRight: 'darf auspacken, wenn die Antwort stimmt',
    notNow: 'packt dieses Mal noch nicht aus',
    /** on the TV once the gift is closed again */
    staysWrapped: (name: string): string => `${name} packt später aus`,
    nowOn: 'Ab dem nächsten Geschenk mit Quizfrage',
    nowOff: 'Ab dem nächsten Geschenk ohne Quizfrage',
    eyebrow: (topic: string): string => `Erst die Frage · ${topic}`,
    /** above a question of the party's own, which has no topic */
    first: 'Erst die Frage',
    topics: {
      geography: 'Geografie',
      sights: 'Sehenswürdigkeiten',
      history: 'Geschichte und Staat',
      culture: 'Kultur',
      food: 'Essen und Trinken',
      sport: 'Sport',
      language: 'Sprache',
      christmas: 'Weihnachten und Bräuche',
      nature: 'Natur',
      invention: 'Erfindungen und Wirtschaft',
      everyday: 'Alltag',
    },
    /** what a screen reader says for an answer button */
    option: (key: number, answer: string): string => `Antwort ${key}: ${answer}`,
    /** with the stars of the person, this one included: the list at the side is mostly hidden */
    right: (stars: number): string =>
      stars <= 1 ? 'Richtig! Das ist der erste Stern.' : `Richtig! Das ist Stern Nummer ${stars}.`,
    wrong: (answer: string): string => `Leider nicht. Richtig ist: ${answer}`,
    skip: 'Ohne Antwort weiter',
    stars: (count: number): string =>
      count === 1 ? '1 richtige Antwort' : `${count} richtige Antworten`,
    /** below the greeting of the finale: who answered most questions right */
    crown: (names: readonly string[], stars: number): string => {
      const who =
        names.length === 1
          ? (names[0] ?? '')
          : `${names.slice(0, -1).join(', ')} und ${names[names.length - 1] ?? ''}`;
      const count = stars === 1 ? '1 richtige Antwort' : `${stars} richtige Antworten`;
      return `Die Quizkrone geht an ${who}: ${names.length === 1 ? '' : 'je '}${count}`;
    },
  },

  /** the parcels under the tree: the same sentences as for the doors of the calendar */
  tree: {
    scene: 'Päckchen unter dem Baum',
    label: (parcel: number): string => `Päckchen ${parcel}`,
    opened: (parcel: number, name: string): string => `Päckchen ${parcel}, geöffnet: ${name}`,
    opening: (parcel: number): string => `Päckchen ${parcel} geht auf …`,
    first: 'Wer sucht das erste Päckchen aus?',
    chooses: (name: string): StatusLine => ({
      before: '',
      strong: name,
      after: ' sucht das nächste Päckchen aus',
    }),
    typed: (digits: string): StatusLine => ({
      before: 'Päckchen ',
      strong: digits,
      after: ' – mit Enter öffnen',
    }),
    revealLabel: (parcel: number, name: string): string =>
      `Päckchen ${parcel}: ${name} darf ein Geschenk auspacken`,
    unknown: (parcel: number): string => `Päckchen ${parcel} gibt es nicht`,
    alreadyOpen: (parcel: number): string => `Päckchen ${parcel} ist schon offen`,
    noneOpen: 'Es ist noch kein Päckchen offen',
    closedAgain: (parcel: number): string => `Päckchen ${parcel} ist wieder zu`,
    random: 'Zufälliges Päckchen',
    open: (parcel: number): string => `Päckchen ${parcel} öffnen`,
  },

  display: {
    soundHint: 'Für Ton einmal klicken oder eine Taste drücken',
    soundOff: 'Ton aus',
    soundOn: 'Ton an',
    fullscreen: 'Vollbild',
    /** heading of the list at the side of the calendar */
    gifts: 'Geschenke',
    hideGifts: 'Geschenkeliste ausblenden',
    showGifts: 'Geschenkeliste einblenden',
    /** key that opens a random door, next to "z" which always works */
    randomKey: 'Z',
    /** key for "Aussetzen", next to "s" which always works */
    passKey: 'A',
    setupOnPhone: 'Lieber bequem am Handy oder Tablet einrichten?',
    connectRemote: 'Fernbedienung verbinden',
    phoneAsRemote: 'Handy oder Tablet als Fernbedienung',
  },

  remoteCard: {
    placeholder: 'z. B. 192.168.0.42',
    address: 'Adresse des Laptops im WLAN',
    apply: 'Übernehmen',
    hintBefore: 'So findest du sie unter Windows: Eingabeaufforderung öffnen, ',
    hintAfter: ' eintippen und die IPv4-Adresse ablesen.',
    invalid: 'Bitte die Adresse des Laptops eintragen, zum Beispiel 192.168.0.42',
    needsAddress:
      'Damit Handy oder Tablet den Laptop finden, braucht es einmal seine Adresse im WLAN.',
    qrLabel: (url: string): string => `QR-Code für ${url}`,
    scan: 'QR-Code mit der Kamera scannen. Das Gerät muss im selben WLAN sein wie der Laptop.',
    noneConnected: 'Noch ist kein Handy oder Tablet verbunden.',
    connected: (count: number): string =>
      count === 1 ? '1 Gerät ist verbunden.' : `${count} Geräte sind verbunden.`,
    helpTitle: 'Das Handy kann die Seite nicht öffnen?',
    helpWifi:
      'Handy und Laptop müssen im selben WLAN sein. Ein Gast-WLAN trennt Geräte oft voneinander.',
    helpTestBefore: 'Teste die Adresse zuerst hier am Laptop: ',
    helpTestLink: 'Fernbedienung in einem neuen Tab öffnen',
    helpTestAfter: '.',
    helpFirewall:
      'Sie öffnet sich am Laptop, aber nicht am Handy? Dann blockiert die Firewall des Laptops. Unter Windows das WLAN auf „Privates Netzwerk“ stellen und Docker in der Firewall erlauben.',
    helpLaptop:
      'Sie öffnet sich auch am Laptop nicht? Dann stimmt die Adresse nicht, oder es läuft Podman unter Windows: Dafür braucht es einen Schritt mehr, siehe „Podman on Windows“ in der README.',
  },

  pin: {
    label: 'PIN',
    title: 'Bitte die PIN eingeben',
    text: 'Sie schützt die Auslosung, solange Gäste im WLAN sind.',
    empty: 'Bitte die PIN eintragen.',
    tooMany: 'Zu viele Versuche. Bitte eine Minute warten.',
    wrong: 'Die PIN stimmt nicht.',
  },

  /** the setup: questions of the party's own instead of the built-in ones */
  questions: {
    title: 'Quizfragen',
    builtIn: (count: number): string =>
      `Gestellt werden die ${count} eingebauten Fragen über Deutschland.`,
    own: (count: number): string =>
      count === 1
        ? 'Gestellt wird eure eigene Frage statt der eingebauten.'
        : `Gestellt werden eure ${count} eigenen Fragen statt der eingebauten.`,
    hint: 'Eigene Fragen kommen aus einer Datei mit einer Frage pro Zeile: Frage; richtige Antwort; falsche Antwort; falsche Antwort. Eine Tabelle, als CSV gespeichert, passt genauso. Die Vorlage zeigt, wie es aussieht.',
    upload: 'Eigene Fragen hochladen',
    replace: 'Andere Datei hochladen',
    template: 'Vorlage herunterladen',
    /** the template that is offered in this language */
    templateFile: 'quiz-fragen-vorlage.csv',
    remove: 'Eigene Fragen entfernen',
    removeTitle: 'Eigene Fragen entfernen?',
    removeText: 'Danach werden wieder die eingebauten Fragen über Deutschland gestellt.',
    uploading: 'Lade Fragen hoch …',
    saved: (count: number): string =>
      count === 1
        ? 'Eine eigene Frage ist gespeichert.'
        : `${count} eigene Fragen sind gespeichert.`,
    removed: 'Die eigenen Fragen sind entfernt.',
    notUsed: 'Die Datei wurde nicht übernommen:',
    failed: 'Das Hochladen hat nicht geklappt. Bitte noch einmal versuchen.',
    columns: (line: number, found: number): string =>
      `Zeile ${line}: Erwartet werden vier Felder (Frage, richtige Antwort, zwei falsche Antworten), gefunden ${found === 1 ? 'wurde eins' : `wurden ${found}`}.`,
    questionLength: (line: number, max: number): string =>
      `Zeile ${line}: Die Frage ist länger als ${max} Zeichen.`,
    answerLength: (line: number, max: number): string =>
      `Zeile ${line}: Eine Antwort ist länger als ${max} Zeichen.`,
    sameAnswers: (line: number): string => `Zeile ${line}: Zwei Antworten sind gleich.`,
    tooMany: (max: number): string => `Die Datei enthält mehr als ${max} Fragen.`,
    empty: 'Die Datei enthält keine Fragen.',
    tooLarge: 'Die Datei ist zu groß.',
    unreadable: 'Die Datei konnte nicht gelesen werden.',
    notText:
      'Das ist keine Textdatei. Eine Tabelle bitte als CSV speichern und diese Datei hochladen.',
    more: (count: number): string =>
      count === 1 ? '… und eine weitere Zeile.' : `… und ${count} weitere Zeilen.`,
  },

  setup: {
    language: 'Sprache',
    title: 'Wer feiert mit?',
    lead: 'Trage alle ein, die Geschenke auspacken, und wie viele Geschenke jede Person bekommt. Fotos sind freiwillig.',
    addPerson: 'Person hinzufügen',
    loadSamples: 'Beispieldaten laden',
    resetAll: 'Alles zurücksetzen',
    back: 'Zurück zum Spiel',
    start: 'Kalender starten',
    startNew: 'Neuen Kalender starten',
    save: 'Speichern',
    summary: (people: number, gifts: number, mode: Mode): string =>
      `${people === 1 ? '1 Person' : `${people} Personen`}, ${gifts} ${
        { doors: 'Türchen', race: gifts === 1 ? 'Geschenk' : 'Geschenke', tree: 'Päckchen' }[mode]
      }`,
    nameMissing: 'Bitte einen Namen eintragen',
    tooFewPeople: 'Bitte mindestens zwei Personen eintragen',
    fewerGifts: 'Ein Geschenk weniger',
    moreGifts: 'Ein Geschenk mehr',
    name: 'Name',
    nameOfPerson: (position: number): string => `Name von Person ${position}`,
    samplePerson: (position: number): string => `Person ${position}`,
    gifts: 'Geschenke',
    giftCount: 'Anzahl der Geschenke',
    mainPhoto: 'Hauptfoto',
    useAsMainPhoto: 'Als Hauptfoto verwenden',
    removePhoto: 'Foto entfernen',
    choosePhotos: 'Fotos wählen',
    takePhoto: 'Foto aufnehmen',
    camera: 'Kamera',
    photos: 'Fotos',
    photoHint: (photos: number, giftCount: number): string =>
      photos === 0
        ? 'Noch kein Foto'
        : `${photos === 1 ? '1 Foto' : `${photos} Fotos`} für ${gifts(giftCount)}`,
    tooManyPhotos: (max: number): string => `Höchstens ${max} Fotos pro Person.`,
    unreadable: (count: number): string =>
      count === 1
        ? 'Ein Bild konnte nicht gelesen werden.'
        : `${count} Bilder konnten nicht gelesen werden.`,
    removePerson: 'Person entfernen',
    remove: 'Entfernen',
    samplesTitle: 'Beispieldaten laden?',
    samplesText: 'Die bisherigen Einträge werden ersetzt.',
    replace: 'Ersetzen',
    resetTitle: 'Alles zurücksetzen?',
    resetText:
      'Alle Personen, alle Fotos, eigene Quizfragen und der laufende Kalender werden gelöscht.',
    deleteAll: 'Alles löschen',
    deleting: 'Lösche …',
    saving: 'Speichere …',
    uploading: (done: number, total: number): string => `Lade Fotos hoch (${done} von ${total}) …`,
    offline: 'Der Laptop ist gerade nicht erreichbar. Bitte noch einmal versuchen.',
    tooFast: 'Das ging zu schnell. Bitte kurz warten und noch einmal versuchen.',
    photoTooLarge: 'Ein Foto ist zu groß.',
    photoNotSaved: 'Ein Foto konnte nicht gespeichert werden.',
    saveFailed: 'Das Speichern hat nicht geklappt. Bitte noch einmal versuchen.',
    /** above the choice of the game mode, below the list of people */
    modeTitle: 'Wie wird gespielt?',
    structuralText:
      'Jemand, der schon ausgepackt hat, wurde entfernt oder hat jetzt weniger Geschenke als bereits ausgepackt. Dafür beginnt ein neuer Kalender, alle geöffneten Türchen werden wieder geschlossen.',
  },

  remote: {
    menu: 'Menü',
    lookAtTv: 'Schau zum Fernseher.',
    tvSetupTitle: 'Am Fernseher läuft die Einrichtung',
    tvSetupText: 'Sobald der Kalender startet, geht es hier weiter.',
    connectingTitle: 'Verbindung wird aufgebaut …',
    connectingText: 'Ist das Gerät im selben WLAN wie der Laptop?',
    noTvTitle: 'Der Fernseher ist nicht verbunden',
    noTvText: 'Öffne am Laptop die Seite der Auslosung. Dann geht es hier von selbst weiter.',
    connected: 'Verbunden',
    noTv: 'Fernseher nicht verbunden',
    connecting: 'Verbinde …',
    openDoor: (door: number): string => `Türchen ${door} öffnen`,
    editPlayers: 'Mitspieler bearbeiten',
    hideGifts: 'Geschenkeliste am Fernseher ausblenden',
    showGifts: 'Geschenkeliste am Fernseher einblenden',
    passHint: 'Nicht im Raum? Dann wird neu ausgelost.',
    pausedText: 'Der Fernseher zeigt das Pausenbild.',
  },
};

export type Messages = typeof de;
