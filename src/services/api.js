import { getCurrentAccount, onAuthChange, signInWithEmail, signOut, signUpMentor, signUpStudent } from "./auth.js";
import { backendRequest } from "./backend.js";
import { track } from "./analytics.js";
import {
  addProjectComment, addRestrictedFilesToProject, createConversationInDatabase, createProjectInDatabase,
  getRestrictedFileUrl, loadCommunityFeed, loadFeedPage, loadConversationMessages, loadConversations,
  loadMentorDashboardFromDatabase, loadMentorDirectory, loadMentorIndicatorsFromDatabase,
  loadMentorProfile, loadMentorProjectsFromDatabase, loadMyNotifications, loadMyProjects,
  loadProjectDetails, loadStudentSummary, loadUnpublishedProjects, removeRestrictedFileFromProject,
  runProjectRpc, sendConversationMessage, softDeleteProject, startDirectChatInDatabase,
  toggleProjectLike, toggleProjectRepost, updateMentorProfileInDatabase, updateProjectInDatabase,
  loadUnreadMessageCount, searchProjectsPage, searchMentorsPage,
  reportContentInDatabase, isAdminInDatabase, listModerationQueueInDatabase, reviewModerationItemInDatabase,
} from "./database.js";

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export const ROLE_LABEL = { student: "Estudante", viewer: "Visualizador", mentor: "Mentor" };
export const STAGE_LABEL = { awaiting: "Aguardando avaliação", mentoring: "Em mentoria", adjustments: "Aguardando ajustes", approved: "Aprovado", published: "Publicado", completed: "Concluído" };
export const MENTORSHIP_LABEL = { requested: "Solicitada", accepted: "Aceita", active: "Ativa", ended: "Encerrada", declined: "Recusada" };
export const homeFor = (role) => role === "mentor" ? "/mentor" : "/feed";
export const STICKERS = ["👍", "🎉", "🚀", "💡", "🔧", "🧠", "👏", "🔥", "✅", "🤝", "📐", "🧪"];
export const LIMITS = {
  image: { types: ["image/jpeg", "image/png", "image/webp"], max: 2 * 1024 * 1024 },
  restricted: { exts: ["pdf", "zip", "step", "stp", "stl", "obj", "dwg", "dxf", "f3d", "png", "jpg", "jpeg", "docx", "xlsx", "pptx", "txt"], max: 10 * 1024 * 1024 },
};
export const INSTITUTIONS = ["ITA — Instituto Tecnológico de Aeronáutica", "USP — Universidade de São Paulo", "UNICAMP", "UFMG", "Outra instituição"];
export const parseList = (value) => String(value || "").split(",").map((item) => item.trim()).filter(Boolean).slice(0, 20);

export function validateFile(kind, file) {
  if (kind === "image") {
    if (!LIMITS.image.types.includes(file.type)) return `"${file.name}": use JPG, PNG ou WEBP.`;
    if (file.size > LIMITS.image.max) return `"${file.name}" excede 2 MB.`;
    return null;
  }
  const ext = file.name.split(".").pop().toLowerCase();
  if (!LIMITS.restricted.exts.includes(ext)) return `"${file.name}": formato .${ext} não permitido.`;
  if (file.size > LIMITS.restricted.max) return `"${file.name}" excede 10 MB.`;
  return null;
}

let account = null;
let ready = false;
let authSubscription = null;
let version = 0;
const subscribers = new Set();
const notify = () => { version += 1; subscribers.forEach((subscriber) => subscriber()); };
export const subscribe = (subscriber) => { subscribers.add(subscriber); return () => subscribers.delete(subscriber); };
export const getVersion = () => version;
export const me = () => account || { id: null, name: "", initials: "?", role: "student", institution: "", course: "" };
export const isLoggedIn = () => !!account;
export const isAuthReady = () => ready;

export async function initializeAuth() {
  if (authSubscription) return;
  authSubscription = onAuthChange(() => {
    getCurrentAccount().then((nextAccount) => { account = nextAccount; ready = true; notify(); })
      .catch(() => { account = null; ready = true; notify(); });
  });
  try { account = await getCurrentAccount(); }
  finally { ready = true; notify(); }
}

export async function registerStudent({ name, email, institution, course, password }) {
  const cleanedName = String(name || "").trim().replace(/\s+/g, " ");
  if (cleanedName.split(" ").length < 2) throw new ApiError(400, "Informe seu nome completo.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || "").trim())) throw new ApiError(400, "Informe um e-mail válido.");
  if (!INSTITUTIONS.includes(institution)) throw new ApiError(400, "Selecione sua instituição.");
  if (String(password || "").length < 8) throw new ApiError(400, "A senha precisa ter pelo menos 8 caracteres.");
  const result = await signUpStudent({ name: cleanedName, email, institution, course: course || "", password });
  if (result.account) { account = result.account; notify(); }
  track("signup_completed", { role: "student" });
  return result;
}

export async function registerMentor(data) {
  const name = String(data.name || "").trim().replace(/\s+/g, " ");
  if (name.split(" ").length < 2) throw new ApiError(400, "Informe seu nome completo.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(data.email || "").trim())) throw new ApiError(400, "Informe um e-mail válido.");
  if (String(data.password || "").length < 8) throw new ApiError(400, "A senha precisa ter pelo menos 8 caracteres.");
  if (data.password !== data.confirm) throw new ApiError(400, "A confirmação de senha não confere.");
  const result = await signUpMentor({ ...data, name, specialties: Array.isArray(data.specialties) ? data.specialties : parseList(data.specialties), steamAreas: data.steamAreas || [] });
  if (result.account) { account = result.account; notify(); }
  track("signup_completed", { role: "mentor" });
  return result;
}

export async function signIn(credentials) {
  account = await signInWithEmail(credentials);
  notify();
  return account?.role;
}

export async function logout() {
  await signOut();
  account = null;
  notify();
}

export const listFeed = () => loadCommunityFeed();
export const listFeedPage = (options) => loadFeedPage(options);
export const searchProjects = (options) => searchProjectsPage(options);
export const searchMentors = (options) => searchMentorsPage(options);
export const listMyProjects = () => loadMyProjects();
export const myStats = async () => (await loadStudentSummary()).summary;
export const myNotifications = () => loadMyNotifications();
export async function unreadNotificationCount() { return (await loadMyNotifications()).filter((item) => !item.read).length; }
export const markNotificationsRead = (ids) => runProjectRpc("mark_notifications_read", { p_notification_ids: ids });
export const getPost = async (id) => {
  const context = await loadProjectDetails(id);
  if (!context) throw new ApiError(404, "Projeto não encontrado.");
  return context.post;
};
export const getPostContext = (id) => loadProjectDetails(id);
export const createProject = async (data, files) => {
  const id = await createProjectInDatabase(data, files);
  track("project_created", { category: data.category, visibility: data.visibility, seekingMentor: !!data.seekingMentor });
  return id;
};
export const updateProject = (id, patch) => updateProjectInDatabase(id, patch);
export const deleteProject = (id) => softDeleteProject(id);
export const getRestrictedFiles = async (id) => (await loadProjectDetails(id))?.files || [];
export const downloadRestricted = (projectId, fileId) => getRestrictedFileUrl(projectId, fileId);

// Convite .ics da reunião: gerado pelo backend; sem ele, montado aqui com os mesmos campos.
export async function downloadMeetingInvite(meeting) {
  const res = await backendRequest(`/api/v1/meetings/${encodeURIComponent(meeting.id)}/ics`, { raw: true });
  if (res && !res.ok) throw new ApiError(res.status, res.data?.error || "Não foi possível gerar o convite.");
  let blob = res?.ok ? res.data : null;
  if (!blob) {
    const stamp = (t) => new Date(t).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
    const escape = (text) => String(text || "").replace(/([,;\\])/g, "\\$1").replace(/\n/g, "\\n");
    blob = new Blob([[
      "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:withub/meetings", "BEGIN:VEVENT",
      `UID:${meeting.id}@withub`, `DTSTAMP:${stamp(Date.now())}`, `DTSTART:${stamp(meeting.at)}`, `DTEND:${stamp(meeting.at + 3600000)}`,
      "SUMMARY:Mentoria WitHub", `DESCRIPTION:${escape([meeting.note && `Pauta: ${meeting.note}`, meeting.joinUrl && `Sala: ${meeting.joinUrl}`].filter(Boolean).join("\n"))}`,
      meeting.joinUrl ? `LOCATION:${escape(meeting.joinUrl)}` : null, "END:VEVENT", "END:VCALENDAR",
    ].filter(Boolean).join("\r\n")], { type: "text/calendar" });
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = `mentoria-${meeting.id}.ics`; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const addRestrictedFiles = (id, files) => addRestrictedFilesToProject(id, files);
export const removeRestrictedFile = (id, fileId) => removeRestrictedFileFromProject(id, fileId);
export const setEditGrant = (id, mentorId, allowed) => runProjectRpc("set_project_edit_grant", { p_project_id: id, p_mentor_id: mentorId, p_allowed: allowed });
export const toggleLike = (id) => toggleProjectLike(id);
export const listComments = async (id) => (await loadProjectDetails(id))?.comments || [];
export const addComment = (id, text) => {
  const clean = String(text || "").trim();
  if (!clean) throw new ApiError(400, "Escreva um comentário.");
  if (clean.length > 500) throw new ApiError(400, "Comentário muito longo (máx. 500).");
  return addProjectComment(id, clean);
};
export const toggleRepost = (id) => toggleProjectRepost(id);

export const updateMentorProfile = (patch) => updateMentorProfileInDatabase(patch);
export const listMentors = (query = "") => loadMentorDirectory(query);
export const getMentorProfile = (id) => loadMentorProfile(id);
export const getTeam = async (id) => (await loadProjectDetails(id))?.mentoring.team || [];
export const requestMentorship = async (projectId, mentorId) => {
  const result = await runProjectRpc("request_mentorship", { p_project_id: projectId, p_mentor_id: mentorId });
  track("mentorship_requested");
  return result;
};
export const offerMentorship = (projectId) => runProjectRpc("offer_mentorship", { p_project_id: projectId });
export const inviteMentor = (projectId, mentorId) => runProjectRpc("invite_mentor", { p_project_id: projectId, p_mentor_id: mentorId });
export const respondMentorship = (id, accept) => runProjectRpc("respond_mentorship", { p_mentorship_id: id, p_accept: accept });
export const startMentorship = (id) => runProjectRpc("start_mentorship", { p_mentorship_id: id });
export const endMentorship = (id) => runProjectRpc("end_mentorship", { p_mentorship_id: id });
export const addPrivateNote = (id, text) => runProjectRpc("add_project_private_note", { p_project_id: id, p_text: text });
export const sendFeedback = (id, text) => runProjectRpc("send_project_feedback", { p_project_id: id, p_text: text });
export const evaluateProject = (id, { decision, justification }) => runProjectRpc("evaluate_project", { p_project_id: id, p_decision: decision, p_justification: justification });
export const publishProject = async (id) => {
  const result = await runProjectRpc("publish_project", { p_project_id: id });
  track("project_published");
  return result;
};
export const replyToFeedback = (id, text) => runProjectRpc("reply_to_project_feedback", { p_project_id: id, p_text: text });
export const resubmitProject = (id) => runProjectRpc("resubmit_project", { p_project_id: id });
export const getHistory = async (id) => (await loadProjectDetails(id))?.history || [];
export const getMentoringState = async (id) => (await loadProjectDetails(id))?.mentoring;
export const scheduleMeeting = (id, { at, note }) => runProjectRpc("schedule_project_meeting", { p_project_id: id, p_starts_at: new Date(at).toISOString(), p_note: note || "" });
export const setMeetingStatus = (id, status) => runProjectRpc("set_project_meeting_status", { p_meeting_id: id, p_status: status });
export const listMeetings = async (id) => (await loadProjectDetails(id))?.meetings || [];
export const listMentorProjects = (filters) => loadMentorProjectsFromDatabase(filters);
export const mentorDashboard = () => loadMentorDashboardFromDatabase();
// Fase 3B: indicadores das views materializadas (API). Sem a API, cálculo ao vivo como antes.
export async function mentorIndicators() {
  const res = await backendRequest("/api/v1/analytics/mentor-indicators");
  if (res?.ok) return res.data;
  const live = await loadMentorIndicatorsFromDatabase();
  return { source: "live", refreshedAt: null, indicators: live, platform: null, projectsByStage: [], stageDurations: [], decisions: [] };
}
export const exploreProjects = () => loadUnpublishedProjects();
export const recommendProjects = () => loadUnpublishedProjects();
export const listConversations = () => loadConversations();
export const unreadTotal = () => loadUnreadMessageCount();
export const getMessages = (id, options) => loadConversationMessages(id, options);
export const sendMessage = (id, message) => sendConversationMessage(id, message);
export const markRead = (id) => runProjectRpc("mark_conversation_read", { p_conversation_id: id });
export const createConversation = (conversation) => createConversationInDatabase(conversation);
export const startDirectChat = (mentorId, projectId) => startDirectChatInDatabase(mentorId, projectId);

// ── Fase 3B · Matching de mentores ─────────────────────────────────────────
// Depende da API (busca vetorial no servidor). Sem ela: status "unavailable".
const apiError = (res, fallback) => new ApiError(res.status, res.data?.error || fallback);
export async function mentorSuggestions(projectId, limit = 5) {
  const res = await backendRequest(`/api/v1/projects/${encodeURIComponent(projectId)}/mentor-suggestions?limit=${limit}`);
  if (!res) return { status: "unavailable", items: [] };
  if (!res.ok) throw apiError(res, "Não foi possível carregar as sugestões de mentores.");
  return res.data;
}

// ── Fase 3B · Moderação ───────────────────────────────────────────────────
export const REPORT_CATEGORIES = [
  ["ofensivo", "Conteúdo ofensivo"], ["assedio", "Assédio ou ameaça"], ["spam", "Spam ou propaganda"],
  ["dados_pessoais", "Expõe dados pessoais"], ["outro", "Outro motivo"],
];
export async function reportContent({ entityType, entityId, category, reason = "" }) {
  const body = { entityType, entityId, category, reason };
  const res = await backendRequest("/api/v1/moderation/reports", { method: "POST", body });
  if (!res) return reportContentInDatabase(body);
  if (!res.ok) throw apiError(res, "Não foi possível enviar a denúncia.");
  return res.data;
}
export async function moderationMe() {
  const res = await backendRequest("/api/v1/moderation/me");
  if (res?.ok) return res.data;
  try { return await isAdminInDatabase(); } catch { return { isAdmin: false }; }
}
// Cursor: texto opaco quando veio da API; objeto quando veio do Supabase direto.
export async function moderationQueue({ status = "open", cursor = null, limit = 20 } = {}) {
  if (!cursor || typeof cursor === "string") {
    const params = new URLSearchParams({ status, limit: String(limit), ...(cursor ? { cursor } : {}) });
    const res = await backendRequest(`/api/v1/moderation/queue?${params}`);
    if (res?.ok) return res.data;
    if (res) throw apiError(res, "Não foi possível carregar a fila de moderação.");
  }
  return listModerationQueueInDatabase({ status, before: typeof cursor === "object" ? cursor : null, limit });
}
export async function decideModeration(itemId, decision) {
  const res = await backendRequest(`/api/v1/moderation/queue/${encodeURIComponent(itemId)}/decision`, { method: "POST", body: { decision } });
  if (!res) return reviewModerationItemInDatabase(itemId, decision);
  if (!res.ok) throw apiError(res, "Não foi possível registrar a decisão.");
  return res.data;
}
