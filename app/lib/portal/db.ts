import { randomUUID } from 'crypto';
import { getJSON, putJSON, deleteObject } from './storage';

// Small JSON records kept in the same storage as the images.
// Only the admin writes users/templates/categories, and each user writes only
// their own footer file, so plain read-modify-write is safe at this scale.

export interface PortalUser {
  id: string;
  username: string; // login id, lowercase
  name: string; // business / client name
  passwordHash: string;
  active: boolean;
  createdAt: string;
}

export type PublicUser = Omit<PortalUser, 'passwordHash'>;

export interface Template {
  id: string;
  title: string;
  category: string;
  imageKey: string;
  contentType: string;
  createdAt: string;
}

export interface FooterForm {
  businessName: string;
  tagline: string;
  phone: string;
  email: string;
  website: string;
  address: string;
  bg: string;
  fg: string;
  accent: string;
  logoKey: string | null;
}

export interface Footer {
  mode: 'image' | 'form';
  imageKey: string | null; // used when mode = image
  form: FooterForm;
  updatedAt: string;
}

const USERS = 'data/users.json';
const TEMPLATES = 'data/templates.json';
const CATEGORIES = 'data/categories.json';
const footerKey = (userId: string) => `data/footers/${userId}.json`;

export const DEFAULT_CATEGORIES = ['Festive', 'Informative'];

export const EMPTY_FORM: FooterForm = {
  businessName: '',
  tagline: '',
  phone: '',
  email: '',
  website: '',
  address: '',
  bg: '#111827',
  fg: '#FFFFFF',
  accent: '#FF751F',
  logoKey: null,
};

export const toPublic = ({ passwordHash: _omit, ...u }: PortalUser): PublicUser => u;

// ---------- users ----------
export async function listUsers() {
  return getJSON<PortalUser[]>(USERS, []);
}

export async function findUserByUsername(username: string) {
  const users = await listUsers();
  return users.find((u) => u.username === username.trim().toLowerCase()) ?? null;
}

export async function findUserById(id: string) {
  const users = await listUsers();
  return users.find((u) => u.id === id) ?? null;
}

export async function createUser(input: { username: string; name: string; passwordHash: string }) {
  const users = await listUsers();
  const username = input.username.trim().toLowerCase();
  if (users.some((u) => u.username === username)) throw new Error('That login ID is already taken');
  const user: PortalUser = {
    id: randomUUID(),
    username,
    name: input.name.trim(),
    passwordHash: input.passwordHash,
    active: true,
    createdAt: new Date().toISOString(),
  };
  users.push(user);
  await putJSON(USERS, users);
  return user;
}

export async function updateUser(id: string, patch: Partial<Pick<PortalUser, 'name' | 'passwordHash' | 'active'>>) {
  const users = await listUsers();
  const i = users.findIndex((u) => u.id === id);
  if (i === -1) throw new Error('User not found');
  users[i] = { ...users[i], ...patch };
  await putJSON(USERS, users);
  return users[i];
}

export async function deleteUser(id: string) {
  const users = await listUsers();
  await putJSON(USERS, users.filter((u) => u.id !== id));
  const footer = await getFooter(id);
  if (footer.imageKey) await deleteObject(footer.imageKey);
  if (footer.form.logoKey) await deleteObject(footer.form.logoKey);
  await deleteObject(footerKey(id));
}

// ---------- categories ----------
export async function listCategories() {
  return getJSON<string[]>(CATEGORIES, DEFAULT_CATEGORIES);
}

export async function addCategory(name: string) {
  const clean = name.trim();
  const cats = await listCategories();
  if (!clean) throw new Error('Category name is required');
  if (cats.some((c) => c.toLowerCase() === clean.toLowerCase())) throw new Error('Category already exists');
  cats.push(clean);
  await putJSON(CATEGORIES, cats);
  return cats;
}

export async function removeCategory(name: string) {
  const templates = await listTemplates();
  if (templates.some((t) => t.category === name)) {
    throw new Error('Move or delete the flyers in this category first');
  }
  const cats = (await listCategories()).filter((c) => c !== name);
  await putJSON(CATEGORIES, cats);
  return cats;
}

// ---------- templates ----------
export async function listTemplates() {
  const list = await getJSON<Template[]>(TEMPLATES, []);
  return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function findTemplate(id: string) {
  return (await listTemplates()).find((t) => t.id === id) ?? null;
}

export async function addTemplate(t: Omit<Template, 'id' | 'createdAt'> & { id?: string }) {
  const list = await listTemplates();
  const template: Template = { ...t, id: t.id ?? randomUUID(), createdAt: new Date().toISOString() };
  list.push(template);
  await putJSON(TEMPLATES, list);
  return template;
}

export async function deleteTemplate(id: string) {
  const list = await listTemplates();
  const t = list.find((x) => x.id === id);
  if (!t) return;
  await putJSON(TEMPLATES, list.filter((x) => x.id !== id));
  await deleteObject(t.imageKey);
}

// ---------- footers ----------
export async function getFooter(userId: string): Promise<Footer> {
  const f = await getJSON<Footer | null>(footerKey(userId), null);
  return f ?? { mode: 'form', imageKey: null, form: { ...EMPTY_FORM }, updatedAt: '' };
}

export async function saveFooter(userId: string, footer: Footer) {
  await putJSON(footerKey(userId), footer);
}
