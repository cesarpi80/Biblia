'use server';

import {
  type ApiError,
  announcementInputSchema,
  connectChannelInputSchema,
  eventInputSchema,
  resolveReportInputSchema,
  setContactStatusInputSchema,
  setPrayerStatusInputSchema,
  updateChurchSettingsInputSchema,
  updateMemberRoleInputSchema,
  uploadInputSchema,
  uploadResponseSchema,
} from '@bibleapp/shared';
import { redirect } from 'next/navigation';
import type { z } from 'zod';
import { apiRequest } from '@/lib/api';
import { authOption } from '@/lib/panel';

type Method = 'POST' | 'PUT' | 'PATCH' | 'DELETE';

const text = (formData: FormData, name: string): string => {
  const value = formData.get(name);
  return typeof value === 'string' ? value : '';
};
const nullable = (formData: FormData, name: string): string | null => text(formData, name) || null;
const checked = (formData: FormData, name: string): boolean => formData.get(name) === 'on';
const id = (formData: FormData): string => encodeURIComponent(text(formData, 'id'));

/** Pages under /dashboard/church that a form may return to. */
const BACK = /^\/dashboard\/church(\/[a-z-]+)?(\?[a-z=&]*)?$/;

function backTo(formData: FormData, fallback: string): string {
  const back = text(formData, 'back');
  return BACK.test(back) ? back : fallback;
}

function withParam(path: string, param: string): string {
  return `${path}${path.includes('?') ? '&' : '?'}${param}`;
}

function errorKey(error: ApiError['error']): string {
  const field = error.fields ? Object.values(error.fields)[0] : undefined;
  return field ?? error.code;
}

function invalid(path: string, error: z.ZodError): never {
  redirect(withParam(path, `error=${error.issues[0]?.message ?? 'errors.validation'}`));
}

/** Sends a write to the API and returns to the page with a notice. */
async function send(path: string, method: Method, body: unknown, back: string): Promise<never> {
  const result = await apiRequest(path, {
    method,
    ...(body === undefined ? {} : { body }),
    ...(await authOption()),
  });
  redirect(withParam(back, result.ok ? 'done=1' : `error=${errorKey(result.error)}`));
}

// Announcements ---------------------------------------------------------------

export async function saveAnnouncementAction(formData: FormData): Promise<void> {
  const back = '/dashboard/church/announcements';
  const input = announcementInputSchema.safeParse({
    title: text(formData, 'title'),
    body: text(formData, 'body'),
    imageKey: nullable(formData, 'imageKey'),
    pinned: checked(formData, 'pinned'),
    publishAt: nullable(formData, 'publishAt'),
    expiresAt: nullable(formData, 'expiresAt'),
  });
  if (!input.success) invalid(back, input.error);
  const existing = id(formData);
  await send(
    existing ? `/church/announcements/${existing}` : '/church/announcements',
    existing ? 'PUT' : 'POST',
    input.data,
    back,
  );
}

export async function deleteAnnouncementAction(formData: FormData): Promise<void> {
  await send(
    `/church/announcements/${id(formData)}`,
    'DELETE',
    undefined,
    '/dashboard/church/announcements',
  );
}

// Events ----------------------------------------------------------------------

export async function saveEventAction(formData: FormData): Promise<void> {
  const back = '/dashboard/church/events';
  const input = eventInputSchema.safeParse({
    title: text(formData, 'title'),
    description: text(formData, 'description'),
    location: text(formData, 'location'),
    startsAt: text(formData, 'startsAt'),
    endsAt: text(formData, 'endsAt'),
    allDay: checked(formData, 'allDay'),
  });
  if (!input.success) invalid(back, input.error);
  const existing = id(formData);
  await send(
    existing ? `/church/events/${existing}` : '/church/events',
    existing ? 'PUT' : 'POST',
    input.data,
    back,
  );
}

export async function deleteEventAction(formData: FormData): Promise<void> {
  await send(`/church/events/${id(formData)}`, 'DELETE', undefined, '/dashboard/church/events');
}

// Prayer requests -------------------------------------------------------------

export async function setPrayerStatusAction(formData: FormData): Promise<void> {
  const back = backTo(formData, '/dashboard/church/prayers');
  const input = setPrayerStatusInputSchema.safeParse({ status: text(formData, 'status') });
  if (!input.success) invalid(back, input.error);
  await send(`/church/prayers/${id(formData)}/status`, 'PATCH', input.data, back);
}

// Sermons ---------------------------------------------------------------------

export async function connectChannelAction(formData: FormData): Promise<void> {
  const back = '/dashboard/church/sermons';
  const input = connectChannelInputSchema.safeParse({ url: text(formData, 'url') });
  if (!input.success) invalid(back, input.error);
  await send('/church/sermons/channel', 'POST', input.data, back);
}

export async function disconnectChannelAction(): Promise<void> {
  await send('/church/sermons/channel', 'DELETE', undefined, '/dashboard/church/sermons');
}

export async function setSermonHiddenAction(formData: FormData): Promise<void> {
  await send(
    `/church/sermons/${id(formData)}`,
    'PATCH',
    { hidden: text(formData, 'hidden') === 'true' },
    '/dashboard/church/sermons',
  );
}

// Contact requests and reports ------------------------------------------------

export async function setContactStatusAction(formData: FormData): Promise<void> {
  const back = '/dashboard/church/contacts';
  const input = setContactStatusInputSchema.safeParse({ status: text(formData, 'status') });
  if (!input.success) invalid(back, input.error);
  await send(`/church/contact-requests/${id(formData)}`, 'PATCH', input.data, back);
}

export async function resolveReportAction(formData: FormData): Promise<void> {
  const back = '/dashboard/church/reports';
  const input = resolveReportInputSchema.safeParse({
    status: text(formData, 'status'),
    removeContent: text(formData, 'removeContent') === 'true',
  });
  if (!input.success) invalid(back, input.error);
  await send(`/church/reports/${id(formData)}`, 'PATCH', input.data, back);
}

// Members and settings --------------------------------------------------------

export async function setMemberRoleAction(formData: FormData): Promise<void> {
  const back = '/dashboard/church/members';
  const input = updateMemberRoleInputSchema.safeParse({ role: text(formData, 'role') });
  if (!input.success) invalid(back, input.error);
  await send(`/church/members/${id(formData)}`, 'PATCH', input.data, back);
}

export async function regenerateJoinCodeAction(): Promise<void> {
  await send('/church/join-code', 'POST', undefined, '/dashboard/church/members');
}

export async function saveSettingsAction(formData: FormData): Promise<void> {
  const back = '/dashboard/church/settings';
  const input = updateChurchSettingsInputSchema.safeParse({
    name: text(formData, 'name'),
    city: text(formData, 'city'),
    country: text(formData, 'country'),
    languageMode: text(formData, 'languageMode'),
    contactEmail: text(formData, 'contactEmail'),
    givingUrl: text(formData, 'givingUrl'),
    // The stored logo is only touched when the pastor replaced or removed it.
    ...(text(formData, 'logoKeyChanged') ? { logoKey: nullable(formData, 'logoKey') } : {}),
  });
  if (!input.success) invalid(back, input.error);
  await send('/church/settings', 'PATCH', input.data, back);
}

// Uploads (called from the browser before it PUTs the file to storage) -----------

export type UploadResult =
  { ok: true; uploadUrl: string; key: string } | { ok: false; error: string };

export async function requestUploadAction(input: {
  kind: 'logo' | 'announcement';
  contentType: string;
  size: number;
}): Promise<UploadResult> {
  const body = uploadInputSchema.safeParse(input);
  if (!body.success)
    return { ok: false, error: body.error.issues[0]?.message ?? 'errors.validation' };
  const result = await apiRequest('/church/uploads', {
    method: 'POST',
    body: body.data,
    schema: uploadResponseSchema,
    ...(await authOption()),
  });
  return result.ok ? { ok: true, ...result.data } : { ok: false, error: errorKey(result.error) };
}
