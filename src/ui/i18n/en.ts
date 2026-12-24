/** English wording of the interface. */
import type { Messages } from './de';

const gifts = (n: number): string => (n === 1 ? '1 gift' : `${n} gifts`);

export const en: Messages = {
  switchTo: 'Deutsch',
  titles: { display: 'Christmas Gift Draw', remote: 'Gift Draw Remote' },

  common: {
    someone: 'Someone',
    cancel: 'Cancel',
    close: 'Close',
    next: 'Next',
    calendar: 'Calendar',
    players: 'Players',
    remote: 'Remote control',
    randomDoor: 'Random door',
    undo: 'Undo',
    newCalendar: 'New calendar',
    viewCalendar: 'View calendar',
    laptopOffline: 'The laptop cannot be reached right now.',
    pass: 'Skip',
    pause: 'Break',
    resume: 'Continue',
    gameMode: 'Game mode',
    startRace: 'Start the race',
  },

  game: {
    doorLabel: (door) => `Door ${door}`,
    doorOpened: (door, name) => `Door ${door}, opened: ${name}`,
    opening: (door) => `Door ${door} is opening …`,
    allUnwrapped: 'All gifts are unwrapped',
    firstDoor: 'Who opens the first door?',
    chooses: (name) => ({ before: '', strong: name, after: ' picks the next door' }),
    typed: (digits) => ({ before: 'Door ', strong: digits, after: ' – press Enter to open' }),
    remaining: (n) => (n > 0 ? `${n} left` : 'done'),
    progress: (opened, total) => `${opened} of ${total} gifts unwrapped`,
    unwraps: 'gets to unwrap a gift',
    revealLabel: (door, name) => `Door ${door}: ${name} gets to unwrap a gift`,
    afterwards: (remaining, name) =>
      remaining === 0
        ? `That was the last gift for ${name}.`
        : remaining === 1
          ? `After this, 1 more gift is waiting for ${name}.`
          : `After this, ${remaining} more gifts are waiting for ${name}.`,
    unknownDoor: (door) => `There is no door ${door}`,
    alreadyOpen: (door) => `Door ${door} is already open`,
    noDoorOpen: 'No door is open yet',
    closedAgain: (door) => `Door ${door} is closed again`,
    newGameTitle: 'Start a new calendar?',
    newGameText: 'All opened doors will be closed again.',
    merryChristmas: 'Merry Christmas!',
    allUnwrappedSentence: 'All gifts are unwrapped.',
    sitsOut: (names) =>
      names.length === 1
        ? `${names[0]} sits this one out`
        : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} sit this one out`,
    pausedText: 'We will be right back.',
    afterThisGift: 'The look changes after this gift',
  },

  mode: {
    look: 'Look',
    doors: 'Doors',
    race: 'Reindeer race',
    tree: 'Under the tree',
    doorsText: 'Every gift is a door. Whoever just had their turn picks the next one.',
    raceText: 'Every gift is a race. Whoever owns the winning reindeer unwraps it.',
    treeText:
      'Every gift is a parcel under the tree. Whoever just had their turn picks the next one.',
    order: 'Order',
    free: 'Random',
    rounds: 'Rounds',
    freeText:
      'A free draw: whoever has more gifts left is drawn more often, but never twice in a row.',
    roundsText:
      'Everybody has a turn before anybody has the next one. Whoever unwrapped less catches up first.',
    betweenGifts:
      'Everything can change at any time: the look between two gifts, the task from the next gift on.',
    nowDoors: 'On with the doors',
    nowRace: 'On with the reindeer race',
    nowTree: 'On with the parcels under the tree',
    nowRounds: 'Rounds from now on',
    nowFree: 'A free draw again from now on',
  },

  race: {
    track: 'Race track',
    finish: 'Finish',
    first: 'Who starts the first race?',
    starts: (name) => ({ before: '', strong: name, after: ' starts the next race' }),
    running: 'The race is on …',
    ready: 'On your marks …',
    set: 'Get set …',
    go: 'Go!',
    leads: (name) => ({ before: '', strong: name, after: ' is in the lead' }),
    stumbles: (name) => ({ before: '', strong: name, after: ' stumbles!' }),
    solo: (name) => ({ before: '', strong: name, after: ' runs alone' }),
    neckAndNeck: 'Neck and neck!',
    wins: (name) => ({ before: '', strong: name, after: ' wins!' }),
    gift: (number) => `Gift ${number}`,
    revealLabel: (number, name) => `Gift ${number}: ${name} gets to unwrap a gift`,
    undone: 'The last race does not count',
    noneYet: 'No gift is unwrapped yet',
  },

  quiz: {
    task: 'Task',
    none: 'None',
    question: 'Quiz question',
    noneText: 'Whoever is drawn unwraps right away.',
    questionText:
      'Whoever is drawn gets a question about Germany first. A right answer earns a star.',
    questionTextOwn:
      'Whoever is drawn gets one of your own questions first. A right answer earns a star.',
    wrongAnswer: 'Wrong answer',
    lenient: 'Costs nothing',
    strict: 'No gift',
    lenientText: 'The gift is unwrapped all the same.',
    strictText:
      'Only a right answer unwraps the gift. After a wrong answer or none, the gift stays closed and the person has another turn later.',
    nowStrict: 'From the next gift on, only a right answer unwraps',
    nowLenient: 'From the next gift on, a wrong answer costs nothing',
    ifRight: 'unwraps a gift if the answer is right',
    notNow: 'does not unwrap this time',
    staysWrapped: (name) => `${name} unwraps later`,
    nowOn: 'With a quiz question from the next gift on',
    nowOff: 'Without a quiz question from the next gift on',
    eyebrow: (topic) => `First the question · ${topic}`,
    first: 'First the question',
    topics: {
      geography: 'Geography',
      sights: 'Sights',
      history: 'History and politics',
      culture: 'Culture',
      food: 'Food and drink',
      sport: 'Sport',
      language: 'Language',
      christmas: 'Christmas and customs',
      nature: 'Nature',
      invention: 'Inventions and industry',
      everyday: 'Everyday life',
    },
    option: (key, answer) => `Answer ${key}: ${answer}`,
    right: (stars) =>
      stars <= 1 ? 'Correct! That is the first star.' : `Correct! That is star number ${stars}.`,
    wrong: (answer) => `Not quite. The right answer is: ${answer}`,
    skip: 'Continue without an answer',
    stars: (count) => (count === 1 ? '1 right answer' : `${count} right answers`),
    crown: (names, stars) => {
      const who =
        names.length === 1
          ? (names[0] ?? '')
          : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1] ?? ''}`;
      const count = stars === 1 ? '1 right answer' : `${stars} right answers`;
      return `The quiz crown goes to ${who}: ${count}${names.length === 1 ? '' : ' each'}`;
    },
  },

  tree: {
    scene: 'Parcels under the tree',
    label: (parcel) => `Parcel ${parcel}`,
    opened: (parcel, name) => `Parcel ${parcel}, opened: ${name}`,
    opening: (parcel) => `Parcel ${parcel} is opening …`,
    first: 'Who picks the first parcel?',
    chooses: (name) => ({ before: '', strong: name, after: ' picks the next parcel' }),
    typed: (digits) => ({ before: 'Parcel ', strong: digits, after: ' – press Enter to open' }),
    revealLabel: (parcel, name) => `Parcel ${parcel}: ${name} gets to unwrap a gift`,
    unknown: (parcel) => `There is no parcel ${parcel}`,
    alreadyOpen: (parcel) => `Parcel ${parcel} is already open`,
    noneOpen: 'No parcel is open yet',
    closedAgain: (parcel) => `Parcel ${parcel} is closed again`,
    random: 'Random parcel',
    open: (parcel) => `Open parcel ${parcel}`,
  },

  display: {
    soundHint: 'Click once or press a key for sound',
    soundOff: 'Turn sound off',
    soundOn: 'Turn sound on',
    fullscreen: 'Full screen',
    gifts: 'Gifts',
    hideGifts: 'Hide the list of gifts',
    showGifts: 'Show the list of gifts',
    randomKey: 'R',
    passKey: 'S',
    setupOnPhone: 'Rather set things up on a phone or tablet?',
    connectRemote: 'Connect a remote',
    phoneAsRemote: 'Phone or tablet as a remote',
  },

  remoteCard: {
    placeholder: 'e.g. 192.168.0.42',
    address: 'Address of the laptop on the Wi-Fi',
    apply: 'Apply',
    hintBefore: 'How to find it on Windows: open the Command Prompt, type ',
    hintAfter: ' and read the IPv4 address.',
    invalid: 'Please enter the address of the laptop, for example 192.168.0.42',
    needsAddress:
      'For a phone or tablet to find the laptop, its address on the Wi-Fi is needed once.',
    qrLabel: (url) => `QR code for ${url}`,
    scan: 'Scan the QR code with the camera. The device must be on the same Wi-Fi as the laptop.',
    noneConnected: 'No phone or tablet is connected yet.',
    connected: (count) =>
      count === 1 ? '1 device is connected.' : `${count} devices are connected.`,
    helpTitle: 'The phone cannot open the page?',
    helpWifi:
      'Phone and laptop must be on the same Wi-Fi. A guest Wi-Fi often keeps devices apart.',
    helpTestBefore: 'Test the address here on the laptop first: ',
    helpTestLink: 'open the remote in a new tab',
    helpTestAfter: '.',
    helpFirewall:
      'It opens on the laptop, but not on the phone? Then the firewall of the laptop blocks it. On Windows, set the Wi-Fi to "Private network" and allow Docker in the firewall.',
    helpLaptop:
      'It does not open on the laptop either? Then the address is wrong, or Podman is running on Windows: that needs one more step, see "Podman on Windows" in the README.',
  },

  pin: {
    label: 'PIN',
    title: 'Please enter the PIN',
    text: 'It protects the draw while guests are on the Wi-Fi.',
    empty: 'Please enter the PIN.',
    tooMany: 'Too many attempts. Please wait a minute.',
    wrong: 'That PIN is not correct.',
  },

  questions: {
    title: 'Quiz questions',
    builtIn: (count) => `The ${count} built-in questions about Germany are asked.`,
    own: (count) =>
      count === 1
        ? 'Your own question is asked instead of the built-in ones.'
        : `Your ${count} own questions are asked instead of the built-in ones.`,
    hint: 'Your own questions come from a file with one question per line: question, right answer, wrong answer, wrong answer. A spreadsheet saved as CSV works just as well. The template shows what it looks like.',
    upload: 'Upload your own questions',
    replace: 'Upload another file',
    template: 'Download a template',
    templateFile: 'quiz-questions-template.csv',
    remove: 'Remove your own questions',
    removeTitle: 'Remove your own questions?',
    removeText: 'After that the built-in questions about Germany are asked again.',
    uploading: 'Uploading questions …',
    saved: (count) =>
      count === 1
        ? 'One question of your own is saved.'
        : `${count} questions of your own are saved.`,
    removed: 'Your own questions are removed.',
    notUsed: 'The file was not used:',
    failed: 'The upload did not work. Please try again.',
    columns: (line, found) =>
      `Line ${line}: four fields are expected (question, right answer, two wrong answers), found ${found}.`,
    questionLength: (line, max) => `Line ${line}: the question is longer than ${max} characters.`,
    answerLength: (line, max) => `Line ${line}: an answer is longer than ${max} characters.`,
    sameAnswers: (line) => `Line ${line}: two answers are the same.`,
    tooMany: (max) => `The file holds more than ${max} questions.`,
    empty: 'The file holds no questions.',
    tooLarge: 'The file is too large.',
    unreadable: 'The file could not be read.',
    notText: 'This is not a text file. Please save a spreadsheet as CSV and upload that file.',
    more: (count) => (count === 1 ? '… and one more line.' : `… and ${count} more lines.`),
  },

  setup: {
    language: 'Language',
    title: 'Who is celebrating?',
    lead: 'Add everyone who unwraps gifts, and how many gifts each person gets. Photos are optional.',
    addPerson: 'Add person',
    loadSamples: 'Load sample data',
    resetAll: 'Reset everything',
    back: 'Back to the game',
    start: 'Start calendar',
    startNew: 'Start new calendar',
    save: 'Save',
    summary: (people, gifts, mode) => {
      const noun = { doors: 'door', race: 'gift', tree: 'parcel' }[mode];
      return `${people === 1 ? '1 person' : `${people} people`}, ${gifts} ${noun}${gifts === 1 ? '' : 's'}`;
    },
    nameMissing: 'Please enter a name',
    tooFewPeople: 'Please enter at least two people',
    fewerGifts: 'One gift fewer',
    moreGifts: 'One gift more',
    name: 'Name',
    nameOfPerson: (position) => `Name of person ${position}`,
    samplePerson: (position) => `Person ${position}`,
    gifts: 'Gifts',
    giftCount: 'Number of gifts',
    mainPhoto: 'Main photo',
    useAsMainPhoto: 'Use as main photo',
    removePhoto: 'Remove photo',
    choosePhotos: 'Choose photos',
    takePhoto: 'Take a photo',
    camera: 'Camera',
    photos: 'Photos',
    photoHint: (photos, giftCount) =>
      photos === 0
        ? 'No photo yet'
        : `${photos === 1 ? '1 photo' : `${photos} photos`} for ${gifts(giftCount)}`,
    tooManyPhotos: (max) => `At most ${max} photos per person.`,
    unreadable: (count) =>
      count === 1 ? 'One image could not be read.' : `${count} images could not be read.`,
    removePerson: 'Remove person',
    remove: 'Remove',
    samplesTitle: 'Load sample data?',
    samplesText: 'Your current entries will be replaced.',
    replace: 'Replace',
    resetTitle: 'Reset everything?',
    resetText:
      'All people, all photos, your own quiz questions and the calendar in progress will be deleted.',
    deleteAll: 'Delete everything',
    deleting: 'Deleting …',
    saving: 'Saving …',
    uploading: (done, total) => `Uploading photos (${done} of ${total}) …`,
    offline: 'The laptop cannot be reached right now. Please try again.',
    tooFast: 'That was too fast. Please wait a moment and try again.',
    photoTooLarge: 'A photo is too large.',
    photoNotSaved: 'A photo could not be saved.',
    saveFailed: 'Saving did not work. Please try again.',
    modeTitle: 'How do you play?',
    structuralText:
      'Somebody who already unwrapped gifts was removed, or now has fewer gifts than they unwrapped. This starts a new calendar, and all opened doors are closed again.',
  },

  remote: {
    menu: 'Menu',
    lookAtTv: 'Look at the TV.',
    tvSetupTitle: 'The TV is showing the setup',
    tvSetupText: 'As soon as the calendar starts, things continue here.',
    connectingTitle: 'Connecting …',
    connectingText: 'Is this device on the same Wi-Fi as the laptop?',
    noTvTitle: 'The TV is not connected',
    noTvText: 'Open the draw page on the laptop. Things then continue here by themselves.',
    connected: 'Connected',
    noTv: 'TV not connected',
    connecting: 'Connecting …',
    openDoor: (door) => `Open door ${door}`,
    editPlayers: 'Edit players',
    hideGifts: 'Hide the gift list on the TV',
    showGifts: 'Show the gift list on the TV',
    passHint: 'Not in the room? Then there is a new draw.',
    pausedText: 'The TV shows the break picture.',
  },
};
