/**
 * Schemas and types shared by the server, the TV page and the remote page.
 * Every request body and every WebSocket message is checked against these.
 */
import * as v from 'valibot';

export const LIMITS = {
  minPlayers: 2,
  maxPlayers: 10,
  minGifts: 1,
  maxGifts: 12,
  maxNameLength: 30,
  maxPhotosPerPlayer: 20,
  /** maxPlayers * maxGifts */
  maxDoors: 120,
  jsonBodyBytes: 64 * 1024,
  /** the party's own quiz questions */
  maxQuestions: 500,
  maxQuestionLength: 120,
  maxAnswerLength: 40,
  /** the longest list of questions, with room for letters that take several bytes */
  questionsBodyBytes: 512 * 1024,
  /** the largest calendar with photos, questions and answers needs about 17 KB */
  wsMessageBytes: 32 * 1024,
  uploadBytes: 5 * 1024 * 1024,
  maxConnections: 20,
  photoEdge: 1200,
  maxPinLength: 64,
} as const;

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
export const PLAYER_ID_PATTERN = new RegExp(`^${UUID}$`);
export const PHOTO_FILE_PATTERN = new RegExp(`^${UUID}\\.jpg$`);

const PlayerId = v.pipe(v.string(), v.regex(PLAYER_ID_PATTERN));
const PhotoFile = v.pipe(v.string(), v.regex(PHOTO_FILE_PATTERN));
const Name = v.pipe(
  v.string(),
  v.trim(),
  v.minLength(1),
  v.maxLength(LIMITS.maxNameLength),
  // no control characters (line breaks, tabs, escape sequences)
  v.regex(/^[^\p{Cc}]*$/u),
);
const Gifts = v.pipe(
  v.number(),
  v.integer(),
  v.minValue(LIMITS.minGifts),
  v.maxValue(LIMITS.maxGifts),
);
const Photos = v.pipe(v.array(PhotoFile), v.maxLength(LIMITS.maxPhotosPerPlayer));
const DoorNumber = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(LIMITS.maxDoors));

function unique(values: readonly string[]): boolean {
  return new Set(values).size === values.length;
}

/* ---------- configuration ---------- */

const PlayerSchema = v.strictObject({
  id: PlayerId,
  name: Name,
  gifts: Gifts,
  /** file names in data/photos, photos[0] is the main photo */
  photos: Photos,
});
export type Player = v.InferOutput<typeof PlayerSchema>;

export const ConfigSchema = v.pipe(
  v.strictObject({
    version: v.literal(1),
    players: v.pipe(
      v.array(PlayerSchema),
      v.minLength(LIMITS.minPlayers),
      v.maxLength(LIMITS.maxPlayers),
    ),
  }),
  v.check((c) => unique(c.players.map((p) => p.id)), 'duplicate player id'),
  v.check((c) => unique(c.players.flatMap((p) => p.photos)), 'duplicate photo'),
);
export type Config = v.InferOutput<typeof ConfigSchema>;

/** Body of PUT /api/config. New players carry no id, the server assigns one. */
export const ConfigInputSchema = v.pipe(
  v.strictObject({
    version: v.literal(1),
    players: v.pipe(
      v.array(
        v.strictObject({
          id: v.optional(PlayerId),
          name: Name,
          gifts: Gifts,
          photos: Photos,
        }),
      ),
      v.minLength(LIMITS.minPlayers),
      v.maxLength(LIMITS.maxPlayers),
    ),
  }),
  v.check(
    (c) => unique(c.players.flatMap((p) => (p.id === undefined ? [] : [p.id]))),
    'duplicate player id',
  ),
  v.check((c) => unique(c.players.flatMap((p) => p.photos)), 'duplicate photo'),
);
export type ConfigInput = v.InferOutput<typeof ConfigInputSchema>;

export const LoginSchema = v.strictObject({
  pin: v.pipe(v.string(), v.minLength(1), v.maxLength(LIMITS.maxPinLength)),
});

/** Languages of the interface. */
const LanguageSchema = v.picklist(['de', 'en']);
export type Language = v.InferOutput<typeof LanguageSchema>;

/** Body of PUT /api/language and content of data/settings.json. */
export const SettingsSchema = v.strictObject({ language: LanguageSchema });

/* ---------- the party's own quiz questions ---------- */

function quizText(maxLength: number) {
  return v.pipe(
    v.string(),
    v.trim(),
    v.minLength(1),
    v.maxLength(maxLength),
    // no control characters (line breaks, tabs, escape sequences)
    v.regex(/^[^\p{Cc}]*$/u),
  );
}
const AnswerText = quizText(LIMITS.maxAnswerLength);

/** True if no two of the answers read the same, whatever their capitals. */
export function distinctAnswers(answers: readonly string[]): boolean {
  return unique(answers.map((answer) => answer.toLocaleLowerCase()));
}

/** A question the party wrote itself. As in the built-in catalogue, the first answer is right. */
export const CustomQuestionSchema = v.pipe(
  v.strictObject({
    question: quizText(LIMITS.maxQuestionLength),
    answers: v.strictTuple([AnswerText, AnswerText, AnswerText]),
  }),
  v.check((q) => distinctAnswers(q.answers), 'answers that read the same'),
);
export type CustomQuestion = v.InferOutput<typeof CustomQuestionSchema>;

/** Body of PUT /api/questions and content of data/questions.json. */
export const QuestionsSchema = v.strictObject({
  version: v.literal(1),
  questions: v.pipe(
    v.array(CustomQuestionSchema),
    v.minLength(1),
    v.maxLength(LIMITS.maxQuestions),
  ),
});
export type Questions = v.InferOutput<typeof QuestionsSchema>;

/** Response of GET and PUT /api/config. */
export type ConfigResponse = {
  config: Config | null;
  /** value of PUBLIC_HOST, if set */
  publicHost: string | null;
  /** language chosen for the party, null until somebody chose one */
  language: Language | null;
  /** the party's own quiz questions; empty while the built-in ones are asked */
  questions: CustomQuestion[];
};

/* ---------- game state (lives on the TV page) ---------- */

/**
 * How the draw is shown on the TV: the doors of the calendar, a race of
 * reindeer, or parcels under a Christmas tree.
 */
const ModeSchema = v.picklist(['doors', 'race', 'tree']);
/** How a new evening looks unless the party chooses otherwise: parcels under the tree. */
export const DEFAULT_MODE: v.InferOutput<typeof ModeSchema> = 'tree';
export const MODES = ModeSchema.options;
export type Mode = v.InferOutput<typeof ModeSchema>;

/** One of the three answers of a quiz question: 0 is the right one. */
const AnswerSchema = v.picklist([0, 1, 2]);

const DoorSchema = v.strictObject({
  number: DoorNumber,
  openedBy: v.optional(PlayerId),
  photo: v.optional(PhotoFile),
  /** which quiz question came with this gift: its position in the order of the evening */
  q: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(100_000))),
  /** what was answered to it; missing while nobody answered */
  a: v.optional(AnswerSchema),
  /** true: the gift is only unwrapped after a right answer, otherwise the door closes again */
  strict: v.optional(v.literal(true)),
});
export type Door = v.InferOutput<typeof DoorSchema>;

export const GameStateSchema = v.strictObject({
  version: v.literal(1),
  /** who plays with how many gifts; a calendar is only valid for this roster */
  roster: v.pipe(
    v.array(v.strictObject({ id: PlayerId, gifts: Gifts })),
    v.maxLength(LIMITS.maxPlayers),
  ),
  /** order in the array = position in the grid */
  doors: v.pipe(v.array(DoorSchema), v.maxLength(LIMITS.maxDoors)),
  /** door numbers in the order they were opened */
  history: v.pipe(v.array(DoorNumber), v.maxLength(LIMITS.maxDoors)),
  /** door number whose large reveal is currently shown */
  reveal: v.optional(DoorNumber),
  sound: v.boolean(),
  /**
   * false hides how many gifts everybody has left, for more suspense. A new
   * game starts hidden. Missing means shown: games of older versions did not
   * store their choice.
   */
  counts: v.optional(v.boolean()),
  /**
   * People who were drawn for the door in `reveal` but passed, because they
   * are not in the room. They keep their gift; the door was drawn again.
   */
  passed: v.optional(v.pipe(v.array(PlayerId), v.maxLength(LIMITS.maxPlayers))),
  /**
   * The person whose door closed again after a question they did not answer
   * right. Like the person drawn last they are left out of the next draw,
   * and they choose the next door. Gone as soon as a door opens.
   */
  missed: v.optional(PlayerId),
  /** true while the party takes a break and the TV shows the pause picture */
  paused: v.optional(v.boolean()),
  /** true: everybody has a turn before anybody has the next one; missing means a free draw */
  rounds: v.optional(v.boolean()),
  /** a new game stores its look; missing means the doors, from games of older versions */
  mode: v.optional(ModeSchema),
  /** quiz questions before unwrapping; missing until the party switches them on once */
  quiz: v.optional(
    v.strictObject({
      on: v.boolean(),
      /** fixes the order of the questions for the evening */
      seed: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(0xffff_ffff)),
      /** questions shown so far; kept when a gift is taken back, so none returns early */
      asked: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(100_000)),
      /** true: only a right answer unwraps the gift; missing means a wrong one costs nothing */
      strict: v.optional(v.literal(true)),
    }),
  ),
});
export type GameState = v.InferOutput<typeof GameStateSchema>;

/* ---------- WebSocket messages ---------- */

/** Sent by a remote, relayed to the TV page. */
export const CommandSchema = v.variant('type', [
  /** asks the TV page to send its current state */
  v.strictObject({ type: v.literal('hello') }),
  v.strictObject({ type: v.literal('select'), door: v.nullable(DoorNumber) }),
  v.strictObject({ type: v.literal('open'), door: DoorNumber }),
  v.strictObject({ type: v.literal('next') }),
  v.strictObject({ type: v.literal('undo') }),
  /** opens a closed door picked at random; this is also what starts a race */
  v.strictObject({ type: v.literal('random') }),
  v.strictObject({ type: v.literal('newGame') }),
  /** shows or hides how many gifts everybody has left */
  v.strictObject({ type: v.literal('counts'), shown: v.boolean() }),
  /** the person in the reveal is not there: the door is drawn again for somebody else */
  v.strictObject({ type: v.literal('pass') }),
  /** starts or ends a break */
  v.strictObject({ type: v.literal('pause'), on: v.boolean() }),
  /** draws in rounds, or freely again */
  v.strictObject({ type: v.literal('rounds'), on: v.boolean() }),
  /** changes how the draw is shown; the TV follows between two gifts */
  v.strictObject({ type: v.literal('mode'), mode: ModeSchema }),
  /** a quiz question before unwrapping, or none; it applies from the next gift on */
  v.strictObject({ type: v.literal('quiz'), on: v.boolean() }),
  /** a wrong answer costs the turn, or nothing; it applies from the next gift on */
  v.strictObject({ type: v.literal('strict'), on: v.boolean() }),
  /** answers the question in the reveal: the position of the answer on screen */
  v.strictObject({ type: v.literal('answer'), option: v.picklist([0, 1, 2]) }),
]);
export type Command = v.InferOutput<typeof CommandSchema>;

const PhaseSchema = v.picklist(['idle', 'opening', 'reveal', 'closing', 'finale']);
export type Phase = v.InferOutput<typeof PhaseSchema>;

const SnapshotSchema = v.strictObject({
  /** what the TV currently shows */
  view: v.picklist(['setup', 'game']),
  phase: PhaseSchema,
  game: v.nullable(GameStateSchema),
  /** door highlighted on the TV */
  selected: v.nullable(DoorNumber),
  /** door whose opening animation is running */
  opening: v.nullable(DoorNumber),
  /** number of columns of the calendar on the TV */
  columns: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(LIMITS.maxDoors)),
});
export type Snapshot = v.InferOutput<typeof SnapshotSchema>;

/** Sent by the TV page, relayed to all remotes. */
export const DisplayMessageSchema = v.strictObject({
  type: v.literal('state'),
  snapshot: SnapshotSchema,
});
export type DisplayMessage = v.InferOutput<typeof DisplayMessageSchema>;

/** Sent by the server itself. */
const ServerMessageSchema = v.variant('type', [
  v.strictObject({ type: v.literal('configChanged') }),
  v.strictObject({
    type: v.literal('presence'),
    displays: v.pipe(v.number(), v.integer(), v.minValue(0)),
    remotes: v.pipe(v.number(), v.integer(), v.minValue(0)),
  }),
  /** somebody switched the language of the interface */
  v.strictObject({ type: v.literal('language'), language: LanguageSchema }),
]);
export type ServerMessage = v.InferOutput<typeof ServerMessageSchema>;

export const RoleSchema = v.picklist(['display', 'remote']);
export type Role = v.InferOutput<typeof RoleSchema>;

/** Everything a remote can receive. */
export const RemoteInboundSchema = v.union([DisplayMessageSchema, ServerMessageSchema]);
/** Everything the TV page can receive. */
export const DisplayInboundSchema = v.union([CommandSchema, ServerMessageSchema]);

export function parse<const S extends v.GenericSchema>(
  schema: S,
  input: unknown,
): v.InferOutput<S> | undefined {
  const result = v.safeParse(schema, input);
  return result.success ? result.output : undefined;
}
