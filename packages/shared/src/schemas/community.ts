import { z } from 'zod';
import { localeSchema, platformSchema, roleSchema } from '../enums';
import { registerInputSchema } from './auth';

// ---------------------------------------------------------------------------
// Churches (CLAUDE.md sections 5, 9 and 10)
// ---------------------------------------------------------------------------

export const LANGUAGE_MODES = ['es', 'en', 'bilingual'] as const;
export const languageModeSchema = z.enum(LANGUAGE_MODES);
export type LanguageMode = z.infer<typeof languageModeSchema>;

export const CHURCH_STATUSES = ['pending', 'approved', 'suspended'] as const;
export const churchStatusSchema = z.enum(CHURCH_STATUSES);
export type ChurchStatus = z.infer<typeof churchStatusSchema>;

/** Unambiguous characters only (no 0/O, 1/I/L) so codes can be read aloud. */
export const JOIN_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const JOIN_CODE_LENGTH = 8;
export const joinCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(
    new RegExp(`^[${JOIN_CODE_ALPHABET}]{${JOIN_CODE_LENGTH}}$`),
    'validation.joinCodeInvalid',
  );

/** Deep link encoded in the printable QR; the phone camera opens the app with it. */
export const joinDeepLink = (code: string): string => `bibleapp://join/${code}`;

const required = (max: number) =>
  z.string().trim().min(1, 'validation.required').max(max, 'validation.tooLong');
const optionalUrl = z
  .union([z.url('validation.urlInvalid').max(500, 'validation.tooLong'), z.literal('')])
  .nullable()
  .transform((value) => value || null);

const churchFields = {
  name: required(120),
  city: required(80),
  /** ISO 3166-1 alpha-2, e.g. MX. */
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, 'validation.countryInvalid'),
  languageMode: languageModeSchema,
  contactEmail: z.email('validation.emailInvalid').max(254, 'validation.emailInvalid'),
};

/** Public sign-up form: the church plus the pastor's own account. */
export const churchRegistrationInputSchema = z.object({
  church: z.object(churchFields),
  pastor: registerInputSchema.omit({ track: true }),
});
export type ChurchRegistrationInput = z.infer<typeof churchRegistrationInputSchema>;

export const churchApplicationSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  status: churchStatusSchema,
  createdAt: z.iso.datetime(),
});

export const churchSearchQuerySchema = z.object({
  q: z.string().trim().max(80).optional(),
  city: z.string().trim().max(80).optional(),
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/)
    .optional(),
});

export const publicChurchSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  city: z.string(),
  country: z.string(),
  languageMode: languageModeSchema,
  logoUrl: z.string().nullable(),
});
export type PublicChurch = z.infer<typeof publicChurchSchema>;

export const churchSearchResponseSchema = z.object({ churches: z.array(publicChurchSchema) });

/** The signed-in user's church, as members see it. */
export const myChurchSchema = publicChurchSchema.extend({
  contactEmail: z.string(),
  /** Null unless FEATURE_GIVING_LINK is on and the church set one. */
  givingUrl: z.string().nullable(),
  hasSermons: z.boolean(),
  myRole: roleSchema,
});
export type MyChurch = z.infer<typeof myChurchSchema>;

export const myChurchResponseSchema = z.object({
  church: myChurchSchema.nullable(),
  /** A church this user registered that is still waiting for approval. */
  application: churchApplicationSchema.nullable(),
});
export type MyChurchResponse = z.infer<typeof myChurchResponseSchema>;

export const joinChurchInputSchema = z.object({ code: joinCodeSchema });

export const churchSettingsSchema = z.object({
  id: z.uuid(),
  ...churchFields,
  name: z.string(),
  city: z.string(),
  country: z.string(),
  contactEmail: z.string(),
  givingUrl: z.string().nullable(),
  logoUrl: z.string().nullable(),
  youtubeChannelId: z.string().nullable(),
  joinCode: z.string(),
  joinLink: z.string(),
  status: churchStatusSchema,
  /** Whether the giving link is shown to members (FEATURE_GIVING_LINK). */
  givingEnabled: z.boolean(),
});
export type ChurchSettings = z.infer<typeof churchSettingsSchema>;

export const updateChurchSettingsInputSchema = z
  .object({
    ...churchFields,
    givingUrl: optionalUrl,
    /** Storage key returned by POST /church/uploads, or null to remove the logo. */
    logoKey: z.string().max(200).nullable(),
  })
  .partial();

export const churchMemberSchema = z.object({
  id: z.uuid(),
  displayName: z.string(),
  email: z.string(),
  role: roleSchema,
  joinedAt: z.iso.datetime(),
});
export type ChurchMember = z.infer<typeof churchMemberSchema>;

export const churchMembersResponseSchema = z.object({ members: z.array(churchMemberSchema) });

/** Pastors name leaders; only these two roles can be assigned inside a church. */
export const updateMemberRoleInputSchema = z.object({ role: z.enum(['leader', 'member']) });

export const churchDashboardSchema = z.object({
  members: z.number().int(),
  /** Members with a completed study day in the last 30 days. */
  activeMembers: z.number().int(),
  openPrayers: z.number().int(),
  openContacts: z.number().int(),
  openReports: z.number().int(),
  topSeries: z.array(z.object({ id: z.uuid(), title: z.string(), starts: z.number().int() })),
});
export type ChurchDashboard = z.infer<typeof churchDashboardSchema>;

// Super admin

export const adminChurchSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  city: z.string(),
  country: z.string(),
  languageMode: languageModeSchema,
  contactEmail: z.string(),
  status: churchStatusSchema,
  members: z.number().int(),
  applicant: z.object({ displayName: z.string(), email: z.string() }).nullable(),
  createdAt: z.iso.datetime(),
});
export type AdminChurch = z.infer<typeof adminChurchSchema>;

export const adminChurchesQuerySchema = z.object({ status: churchStatusSchema.optional() });
export const adminChurchesResponseSchema = z.object({ churches: z.array(adminChurchSchema) });
export const setChurchStatusInputSchema = z.object({ status: z.enum(['approved', 'suspended']) });

// ---------------------------------------------------------------------------
// Uploads (logos and announcement images) via signed URLs
// ---------------------------------------------------------------------------

export const UPLOAD_CONTENT_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const UPLOAD_MAX_BYTES = 5 * 1024 * 1024;

export const uploadInputSchema = z.object({
  kind: z.enum(['logo', 'announcement']),
  contentType: z.enum(UPLOAD_CONTENT_TYPES),
  size: z.number().int().positive().max(UPLOAD_MAX_BYTES, 'validation.fileTooLarge'),
});

export const uploadResponseSchema = z.object({
  /** PUT the file here with the same Content-Type; expires in 10 minutes. */
  uploadUrl: z.string(),
  /** Save this key on the announcement or church. */
  key: z.string(),
});

// ---------------------------------------------------------------------------
// Announcements
// ---------------------------------------------------------------------------

export const announcementInputSchema = z
  .object({
    title: required(120),
    body: required(4000),
    imageKey: z.string().max(200).nullable(),
    pinned: z.boolean(),
    /** Defaults to now; a future date schedules it. */
    publishAt: z.iso.datetime().nullable(),
    expiresAt: z.iso.datetime().nullable(),
  })
  .refine((value) => !value.expiresAt || !value.publishAt || value.expiresAt > value.publishAt, {
    message: 'validation.expiresBeforePublish',
    path: ['expiresAt'],
  });
export type AnnouncementInput = z.infer<typeof announcementInputSchema>;

export const announcementSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  body: z.string(),
  imageUrl: z.string().nullable(),
  imageKey: z.string().nullable(),
  pinned: z.boolean(),
  publishAt: z.iso.datetime(),
  expiresAt: z.iso.datetime().nullable(),
  authorName: z.string().nullable(),
});
export type Announcement = z.infer<typeof announcementSchema>;

export const announcementsQuerySchema = z.object({
  /** Leaders and pastors may include scheduled and expired ones. */
  all: z.enum(['true', 'false']).optional(),
});
export const announcementsResponseSchema = z.object({ announcements: z.array(announcementSchema) });

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

export const eventInputSchema = z
  .object({
    title: required(120),
    description: z.string().trim().max(4000, 'validation.tooLong'),
    location: z.string().trim().max(200, 'validation.tooLong'),
    startsAt: z.iso.datetime(),
    endsAt: z.iso.datetime(),
    allDay: z.boolean(),
  })
  .refine((value) => value.endsAt >= value.startsAt, {
    message: 'validation.endsBeforeStart',
    path: ['endsAt'],
  });
export type EventInput = z.infer<typeof eventInputSchema>;

export const churchEventSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  description: z.string(),
  location: z.string(),
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  allDay: z.boolean(),
});
export type ChurchEvent = z.infer<typeof churchEventSchema>;

export const eventsQuerySchema = z.object({
  from: z.iso.datetime().optional(),
  to: z.iso.datetime().optional(),
});
export const eventsResponseSchema = z.object({ events: z.array(churchEventSchema) });

// ---------------------------------------------------------------------------
// Prayer requests
// ---------------------------------------------------------------------------

export const PRAYER_VISIBILITIES = ['church', 'pastor_only'] as const;
export const prayerVisibilitySchema = z.enum(PRAYER_VISIBILITIES);
export const PRAYER_STATUSES = ['open', 'answered', 'hidden'] as const;
export const prayerStatusSchema = z.enum(PRAYER_STATUSES);

export const prayerInputSchema = z.object({
  body: required(1000),
  visibility: prayerVisibilitySchema,
  anonymous: z.boolean(),
});

export const prayerRequestSchema = z.object({
  id: z.uuid(),
  body: z.string(),
  visibility: prayerVisibilitySchema,
  anonymous: z.boolean(),
  status: prayerStatusSchema,
  /** Null when anonymous (except for the author). */
  authorName: z.string().nullable(),
  isMine: z.boolean(),
  prayingCount: z.number().int(),
  iAmPraying: z.boolean(),
  createdAt: z.iso.datetime(),
});
export type PrayerRequest = z.infer<typeof prayerRequestSchema>;

export const prayersQuerySchema = z.object({
  /** `church`: the shared list; `mine`: own requests; `private`: pastor-only requests (pastors). */
  scope: z.enum(['church', 'mine', 'private']).default('church'),
  /** Pastors and leaders may include hidden requests while moderating. */
  includeHidden: z.enum(['true', 'false']).optional(),
});
export const prayersResponseSchema = z.object({ prayers: z.array(prayerRequestSchema) });
export const setPrayerStatusInputSchema = z.object({ status: prayerStatusSchema });

// ---------------------------------------------------------------------------
// Sermons (YouTube)
// ---------------------------------------------------------------------------

export const sermonSchema = z.object({
  id: z.uuid(),
  youtubeVideoId: z.string(),
  title: z.string(),
  thumbnailUrl: z.string().nullable(),
  publishedAt: z.iso.datetime(),
  hidden: z.boolean(),
});
export type Sermon = z.infer<typeof sermonSchema>;

export const sermonsResponseSchema = z.object({ sermons: z.array(sermonSchema) });
export const connectChannelInputSchema = z.object({ url: required(300) });
export const connectChannelResponseSchema = z.object({
  channelId: z.string(),
  title: z.string(),
  imported: z.number().int(),
});
export const setSermonHiddenInputSchema = z.object({ hidden: z.boolean() });

// ---------------------------------------------------------------------------
// Visitor contact requests
// ---------------------------------------------------------------------------

export const contactRequestInputSchema = z.object({ message: required(1000) });

export const contactRequestSchema = z.object({
  id: z.uuid(),
  userName: z.string(),
  userEmail: z.string(),
  locale: localeSchema,
  message: z.string(),
  status: z.enum(['open', 'handled']),
  createdAt: z.iso.datetime(),
});
export type ContactRequest = z.infer<typeof contactRequestSchema>;

export const contactRequestsResponseSchema = z.object({ requests: z.array(contactRequestSchema) });
export const setContactStatusInputSchema = z.object({ status: z.enum(['open', 'handled']) });

// ---------------------------------------------------------------------------
// Moderation
// ---------------------------------------------------------------------------

export const REPORT_TARGETS = ['prayer_request', 'announcement', 'event'] as const;
export const reportInputSchema = z.object({
  targetType: z.enum(REPORT_TARGETS),
  targetId: z.uuid(),
  reason: required(500),
});

export const reportSchema = z.object({
  id: z.uuid(),
  targetType: z.enum(REPORT_TARGETS),
  targetId: z.uuid(),
  reason: z.string(),
  status: z.enum(['open', 'resolved', 'dismissed']),
  /** First characters of the reported content, for the pastor's review. */
  preview: z.string().nullable(),
  createdAt: z.iso.datetime(),
});
export type Report = z.infer<typeof reportSchema>;

export const reportsResponseSchema = z.object({ reports: z.array(reportSchema) });
export const resolveReportInputSchema = z.object({
  status: z.enum(['resolved', 'dismissed']),
  /** Hide the reported prayer request, or delete the reported announcement/event. */
  removeContent: z.boolean(),
});

// ---------------------------------------------------------------------------
// Push notifications
// ---------------------------------------------------------------------------

export const deviceTokenInputSchema = z.object({
  expoToken: z
    .string()
    .trim()
    .regex(/^(Exponent|Expo)PushToken\[[^\]]+\]$/, 'validation.required'),
  platform: platformSchema,
});
