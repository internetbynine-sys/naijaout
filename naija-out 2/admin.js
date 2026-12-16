// Naija Out private admin dashboard.
// Uses only the browser-safe Supabase publishable key. Never add a secret/service-role key here.

const SUPABASE_URL = "https://mlrynyrwfieigwnugcvq.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_9Nny3m-FAtGRFbi9hL-SMA_c6ketks3";

const { createClient } = window.supabase;
const supabaseClient = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});

const $ = (id) => document.getElementById(id);
let currentUser = null;
let allEvents = [];
let toastTimer;

const escapeHTML = (value = "") => String(value).replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[char]));

function setMessage(element, message, type = "") {
  element.textContent = message;
  element.className = `form-message ${type}`.trim();
}

function notify(message) {
  const toast = $("toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 3600);
}

function setBusy(button, busy, label) {
  button.disabled = busy;
  if (busy) button.dataset.originalLabel = button.innerHTML;
  button.innerHTML = busy ? "Please wait…" : (button.dataset.originalLabel || label);
}

function formatDate(value) {
  if (!value) return "Date not set";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date not set";
  return new Intl.DateTimeFormat("en-NG", {
    timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric"
  }).format(date);
}

function toWATInput(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).formatToParts(date).reduce((acc, part) => (acc[part.type] = part.value, acc), {});
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

function fromWATInput(value) {
  if (!value) return null;
  // The dashboard labels event times as West Africa Time (UTC+1), independent of the computer timezone.
  const parsed = new Date(`${value}:00+01:00`);
  if (Number.isNaN(parsed.getTime())) throw new Error("Please enter a valid event date and time.");
  return parsed.toISOString();
}

function slugify(value) {
  return value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 110);
}

function validOptionalURL(value, label) {
  if (!value) return null;
  let url;
  try { url = new URL(value); } catch { throw new Error(`${label} must be a complete URL starting with https:// or http://.`); }
  if (!(["https:", "http:"].includes(url.protocol))) throw new Error(`${label} must use http:// or https://.`);
  return url.href;
}

function statusPill(value) {
  const label = String(value || "unknown").replaceAll("_", " ");
  return `<span class="status-pill ${escapeHTML(value)}">${escapeHTML(label)}</span>`;
}

function showLogin(message = "") {
  $("dashboardView").hidden = true;
  $("loginView").hidden = false;
  if (message) setMessage($("loginMessage"), message, "error");
}

async function showDashboard(user) {
  const { data: profile, error } = await supabaseClient
    .from("profiles").select("role").eq("id", user.id).maybeSingle();

  if (error) throw new Error(`We couldn't check your admin permissions: ${error.message}`);
  if (!profile || profile.role !== "admin") {
    await supabaseClient.auth.signOut();
    throw new Error("This account does not have Naija Out administrator access.");
  }

  currentUser = user;
  $("loginView").hidden = true;
  $("dashboardView").hidden = false;
  $("userEmail").textContent = user.email || "Administrator";
  await loadEvents();
}

async function init() {
  if (!window.supabase || !window.supabase.createClient) {
    showLogin("The secure sign-in library could not load. Please refresh and try again.");
    return;
  }
  try {
    const { data: { session }, error } = await supabaseClient.auth.getSession();
    if (error) throw error;
    if (session?.user) await showDashboard(session.user);
    else showLogin();
  } catch (error) {
    console.error("Naija Out admin session check:", error);
    showLogin(error.message || "We couldn't verify this session. Please sign in again.");
  }
}

async function loadEvents() {
  $("recentRows").innerHTML = '<tr><td colspan="4" class="empty-cell">Loading events…</td></tr>';
  $("eventRows").innerHTML = '<tr><td colspan="6" class="empty-cell">Loading events…</td></tr>';
  const { data, error } = await supabaseClient.from("events").select("*").order("created_at", { ascending: false });
  if (error) throw new Error(`Could not load events: ${error.message}`);
  allEvents = data || [];
  updateStats();
  renderRecent();
  renderEvents();
}

function updateStats() {
  $("statTotal").textContent = allEvents.length;
  $("statPublished").textContent = allEvents.filter((event) => event.status === "published" && event.verification_status === "verified").length;
  $("statPending").textContent = allEvents.filter((event) => event.verification_status === "pending" || event.verification_status === "needs_update").length;
  $("statDraft").textContent = allEvents.filter((event) => event.status === "draft").length;
}

function renderRecent() {
  const rows = [...allEvents].slice(0, 5);
  $("recentRows").innerHTML = rows.length ? rows.map((event) => `
    <tr><td><span class="event-name">${escapeHTML(event.title)}</span><span class="event-sub">${escapeHTML(event.category || "Event")}</span></td>
    <td>${escapeHTML(event.city || "—")}</td><td>${escapeHTML(formatDate(event.starts_at))}</td>
    <td>${statusPill(event.status)}</td></tr>`).join("") : '<tr><td colspan="4" class="empty-cell">No events yet. Add your first event to get started.</td></tr>';
}


function renderEvents() {
  const query = $("eventSearch").value.trim().toLowerCase();
  const status = $("statusFilter").value;
  const verification = $("verificationFilter").value;

  const filtered = allEvents.filter((event) => {
    const searchText = [
      event.title, event.city, event.category, event.venue_name
    ].filter(Boolean).join(" ").toLowerCase();

    return (!query || searchText.includes(query)) &&
      (status === "all" || event.status === status) &&
      (verification === "all" || event.verification_status === verification);
  });

  $("eventRows").innerHTML = filtered.length ? filtered.map((event) => {
    const publishButton = event.status === "published"
      ? `<button class="mini-btn" data-action="unpublish" data-id="${escapeHTML(event.id)}">Unpublish</button>`
      : `<button class="mini-btn" data-action="publish" data-id="${escapeHTML(event.id)}">Verify & publish</button>`;

    return `<tr>
      <td>
        <span class="event-name">${escapeHTML(event.title)}</span>
        <span class="event-sub">${escapeHTML(event.category || "Event")}</span>
      </td>
      <td>${escapeHTML(event.city || "—")}</td>
      <td>${escapeHTML(formatDate(event.starts_at))}</td>
      <td>${statusPill(event.verification_status)}</td>
      <td>${statusPill(event.status)}</td>
      <td>
        <div class="row-actions">
          <button class="mini-btn" data-action="edit" data-id="${escapeHTML(event.id)}">Edit</button>
<button class="mini-btn" data-action="history" data-id="${escapeHTML(event.id)}">View history</button>
${publishButton}
          <button class="mini-btn" data-action="request-updates" data-id="${escapeHTML(event.id)}">Request updates</button>
          <button class="mini-btn danger" data-action="reject" data-id="${escapeHTML(event.id)}">Reject</button>
          <button class="mini-btn danger" data-action="delete" data-id="${escapeHTML(event.id)}">Delete</button>
        </div>
      </td>
    </tr>`;
  }).join("") : '<tr><td colspan="6" class="empty-cell">No events match your filters.</td></tr>';
}


function goTo(view) {
  const views = { overview: "overviewPanel", events: "eventsPanel", new: "newPanel" };
  Object.entries(views).forEach(([key, id]) => $(id).hidden = key !== view);
  document.querySelectorAll(".side-link").forEach((button) => button.classList.toggle("active", button.dataset.view === view));
  if (view === "events") renderEvents();
  window.scrollTo({ top: 0, behavior: "smooth" });
}


function clearEventForm() {
  const preview = $("eventCoverPreview");

  if (preview.dataset.objectUrl) {
    URL.revokeObjectURL(preview.dataset.objectUrl);
    delete preview.dataset.objectUrl;
  }

  $("eventForm").reset();
  $("editingId").value = "";
  $("eventImage").value = "";
  $("eventCoverFile").value = "";
  $("eventCoverPreview").removeAttribute("src");
  $("eventCoverPreviewWrap").hidden = true;
  $("eventCoverMessage").textContent = "JPG, PNG or WebP. Maximum file size: 5 MB.";

  $("formHeading").innerHTML = 'Add an event<span>.</span>';
  $("saveEventButton").innerHTML = 'Save as draft <span>↗</span>';
  setMessage($("formMessage"), "");
  $("verifyPublishButton").hidden = true;
}

function showEventCoverPreview(url, isTemporary = false) {
  const preview = $("eventCoverPreview");

  if (preview.dataset.objectUrl) {
    URL.revokeObjectURL(preview.dataset.objectUrl);
    delete preview.dataset.objectUrl;
  }

  preview.src = url;

  if (isTemporary) {
    preview.dataset.objectUrl = url;
  }

  $("eventCoverPreviewWrap").hidden = false;
}

$("eventCoverFile").addEventListener("change", () => {
  const file = $("eventCoverFile").files[0];
  if (!file) return;

  const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
  const maxSize = 5 * 1024 * 1024;

  if (!allowedTypes.includes(file.type)) {
    $("eventCoverFile").value = "";
    $("eventCoverMessage").textContent = "Please choose a JPG, PNG or WebP image.";
    return;
  }

  if (file.size > maxSize) {
    $("eventCoverFile").value = "";
    $("eventCoverMessage").textContent = "This image is too large. Maximum size is 5 MB.";
    return;
  }

  const previewUrl = URL.createObjectURL(file);
  showEventCoverPreview(previewUrl, true);
  $("eventCoverMessage").textContent = `${file.name} selected successfully.`;
});

$("removeEventCover").addEventListener("click", () => {
  $("eventCoverFile").value = "";
  $("eventImage").value = "";

  const preview = $("eventCoverPreview");

  if (preview.dataset.objectUrl) {
    URL.revokeObjectURL(preview.dataset.objectUrl);
    delete preview.dataset.objectUrl;
  }

  preview.removeAttribute("src");
  $("eventCoverPreviewWrap").hidden = true;
  $("eventCoverMessage").textContent = "Cover image removed. You can choose another image.";
});


async function uploadEventCover(payload) {
  const file = $("eventCoverFile").files[0];

  // No new file selected: keep the existing cover image URL.
  if (!file) {
    return { payload, uploadedPath: null };
  }

  const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
  const maxSize = 5 * 1024 * 1024;

  if (!allowedTypes.includes(file.type)) {
    throw new Error("Please choose a JPG, PNG or WebP image.");
  }

  if (file.size > maxSize) {
    throw new Error("The image must not exceed 5 MB.");
  }

  const extensions = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp"
  };

  const filePath = `events/${currentUser.id}/${crypto.randomUUID()}.${extensions[file.type]}`;

  const { data, error } = await supabaseClient.storage
    .from("event-covers")
    .upload(filePath, file, {
      contentType: file.type,
      upsert: false
    });

  if (error) {
    throw new Error(`Image upload failed: ${error.message}`);
  }

  const { data: publicData } = supabaseClient.storage
    .from("event-covers")
    .getPublicUrl(data.path);

  payload.cover_image_url = publicData.publicUrl;
  $("eventImage").value = publicData.publicUrl;

  return {
    payload,
    uploadedPath: data.path
  };
}

async function removeUploadedEventCover(path) {
  if (!path) return;

  const { error } = await supabaseClient.storage
    .from("event-covers")
    .remove([path]);

  if (error) {
    console.warn("Could not clean up uploaded event cover:", error.message);
  }
}

function collectFormValues() {
  const title = $("eventTitle").value.trim();
  const category = $("eventCategory").value;
  const city = $("eventCity").value;
  const startsAt = fromWATInput($("eventStarts").value);
  const endsAt = fromWATInput($("eventEnds").value);
  if (!title || !category || !city || !startsAt) throw new Error("Please complete the event title, category, city and start date/time.");
  if (endsAt && new Date(endsAt) <= new Date(startsAt)) throw new Error("The event end time must be later than its start time.");

  const minRaw = $("eventPriceMin").value;
  const maxRaw = $("eventPriceMax").value;
  const priceMin = minRaw === "" ? null : Number(minRaw);
  const priceMax = maxRaw === "" ? null : Number(maxRaw);
  if (priceMin !== null && priceMin < 0 || priceMax !== null && priceMax < 0) throw new Error("Ticket prices cannot be negative.");
  if (priceMin !== null && priceMax !== null && priceMax < priceMin) throw new Error("Maximum price cannot be lower than minimum price.");

  return {
    title,
    slug: slugify(title),
    description: $("eventDescription").value.trim() || null,
    category,
    city,
    starts_at: startsAt,
    ends_at: endsAt,
    area: $("eventArea").value.trim() || null,
    venue_name: $("eventVenue").value.trim() || null,
    address: $("eventAddress").value.trim() || null,
    price_min: priceMin,
    price_max: priceMax,
    currency: "NGN",
    ticket_url: validOptionalURL($("eventTicket").value.trim(), "Ticket URL"),
    organiser_name: $("eventOrganiser").value.trim() || null,
    source_url: validOptionalURL($("eventSource").value.trim(), "Official source URL"),
    cover_image_url: validOptionalURL($("eventImage").value.trim(), "Cover image URL")
  };
}


function editEvent(id) {
  const event = allEvents.find((item) => item.id === id);

  if (!event) {
    notify("Event not found. Please refresh the dashboard.");
    return;
  }

  clearEventForm();

  $("editingId").value = event.id;
  $("eventTitle").value = event.title || "";
  $("eventCategory").value = event.category || "";
  $("eventCity").value = event.city || "";
  $("eventStarts").value = toWATInput(event.starts_at);
  $("eventEnds").value = toWATInput(event.ends_at);
  $("eventDescription").value = event.description || "";
  $("eventArea").value = event.area || "";
  $("eventVenue").value = event.venue_name || "";
  $("eventAddress").value = event.address || "";
  $("eventPriceMin").value = event.price_min ?? "";
  $("eventPriceMax").value = event.price_max ?? "";
  $("eventTicket").value = event.ticket_url || "";
  $("eventOrganiser").value = event.organiser_name || "";
  $("eventSource").value = event.source_url || "";
  $("eventImage").value = event.cover_image_url || "";

  // Display the event's existing cover image, if available.
  if (event.cover_image_url) {
    showEventCoverPreview(event.cover_image_url);
    $("eventCoverMessage").textContent = "Current event cover image.";
  }

  $("formHeading").innerHTML = 'Edit event<span>.</span>';
  $("saveEventButton").innerHTML = 'Save changes <span>↗</span>';
  $("verifyPublishButton").hidden = false;

  setMessage(
    $("formMessage"),
    event.status === "published"
      ? "Saving changes to a published event will return it to draft for a fresh verification."
      : "You are editing an existing event."
  );

  goTo("new");
}

async function saveEvent() {
  const editingId = $("editingId").value;
  const payload = collectFormValues();

  // Upload the selected cover before saving the event.
  const upload = await uploadEventCover(payload);
  const finalPayload = upload.payload;

  let result;

  try {
    if (editingId) {
      const original = allEvents.find((item) => item.id === editingId);

      if (original?.status === "published") {
        Object.assign(finalPayload, {
          status: "draft",
          verification_status: "pending",
          verified_by: null,
          last_verified_at: null,
          published_by: null,
          published_at: null
        });
      }

      result = await supabaseClient
        .from("events")
        .update(finalPayload)
        .eq("id", editingId)
        .select("id")
        .single();

    } else {
      Object.assign(finalPayload, {
        status: "draft",
        verification_status: "pending",
        created_by: currentUser.id
      });

      result = await supabaseClient
        .from("events")
        .insert(finalPayload)
        .select("id")
        .single();
    }

    if (result.error) {
      throw new Error(result.error.message);
    }

  } catch (error) {
    // Remove the newly uploaded image if saving the event fails.
    await removeUploadedEventCover(upload.uploadedPath);
    throw error;
  }

  clearEventForm();
  await loadEvents();
  goTo("events");

  notify(
    editingId
      ? "Event changes saved. Check its review status."
      : "Event saved as a draft. It is not public yet."
  );
}


async function publishEvent(id) {
  const event = allEvents.find((item) => item.id === id);
  if (!event) return;

  if (
    event.verification_status === "rejected" ||
    event.verification_status === "needs_update"
  ) {
    notify("Edit this event and resolve its review issues before publishing.");
    return;
  }

  if (!event.source_url) {
    notify("Add an official source URL before publishing this event.");
    editEvent(id);
    return;
  }

  const confirmed = window.confirm(
    `You are confirming that you checked the official source and event details for "${event.title}". Publish it on the public Naija Out website?`
  );

  if (!confirmed) return;

  const { error } = await supabaseClient.rpc("approve_event", {
    p_event_id: id
  });

  if (error) throw new Error(error.message);

  await loadEvents();
  notify("Event approved, recorded and published successfully.");
}


async function moderateEvent(id, action) {
  const event = allEvents.find((item) => item.id === id);
  if (!event) throw new Error("Event not found. Please refresh the dashboard.");

  const isRejection = action === "rejected";
  const actionLabel = isRejection ? "reject" : "request updates for";

  const reason = window.prompt(
    `${isRejection ? "Why are you rejecting" : "What changes are required for"} "${event.title}"?\n\nPlease enter a clear reason (at least 5 characters):`
  );

  if (reason === null) return;

  if (reason.trim().length < 5) {
    notify("Please enter a reason of at least 5 characters.");
    return;
  }

  const confirmed = window.confirm(
    `Are you sure you want to ${actionLabel} "${event.title}"?\n\nReason: ${reason.trim()}\n\nThe event will remain unpublished.`
  );

  if (!confirmed) return;

  const { error } = await supabaseClient.rpc("moderate_event", {
    p_event_id: id,
    p_action: action,
    p_reason: reason.trim()
  });

  if (error) throw new Error(error.message);

  await loadEvents();

  notify(
    isRejection
      ? "Event rejected. The reason has been recorded."
      : "Update request recorded. The event remains unpublished."
  );
}


async function viewReviewHistory(id) {
  const event = allEvents.find((item) => item.id === id);

  if (!event) {
    notify("Event not found. Please refresh the dashboard.");
    return;
  }

  const panel = $("reviewHistoryPanel");
  const content = $("reviewHistoryContent");

  panel.hidden = false;
  $("reviewHistoryEventTitle").textContent = event.title;
  content.innerHTML = '<p class="empty-cell">Loading review history…</p>';

  panel.scrollIntoView({ behavior: "smooth", block: "start" });

  const { data, error } = await supabaseClient
    .from("event_reviews")
    .select("id, action, reason, reviewer_id, created_at")
    .eq("event_id", id)
    .order("created_at", { ascending: false });

  if (error) {
    content.innerHTML = '<p class="empty-cell">Could not load review history.</p>';
    throw new Error(error.message);
  }

  if (!data || data.length === 0) {
    content.innerHTML = '<p class="empty-cell">No review decisions have been recorded for this event yet.</p>';
    return;
  }
const reviewerIds = [...new Set(data.map((review) => review.reviewer_id))];

const { data: reviewers, error: reviewersError } = await supabaseClient
  .from("profiles")
  .select("id, display_name")
  .in("id", reviewerIds);

const reviewerNames = Object.fromEntries(
  (reviewers || []).map((reviewer) => [
    reviewer.id,
    reviewer.display_name || "Naija Out Administrator"
  ])
);
  content.innerHTML = data.map((review) => {
    const actionLabels = {
      approved: "Approved for publication",
      rejected: "Event rejected",
      needs_update: "Updates requested"
    };

    const actionLabel = actionLabels[review.action] || review.action;
    const date = new Intl.DateTimeFormat("en-NG", {
      timeZone: "Africa/Lagos",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit"
    }).format(new Date(review.created_at));

    return `
      <article class="review-history-item">
        <div class="review-history-heading">
          <strong>${escapeHTML(actionLabel)}</strong>
          ${statusPill(review.action)}
        </div>
        <p>${escapeHTML(review.reason || "No reason was recorded.")}</p>
        <small>Reviewed by: ${escapeHTML(
  reviewerNames[review.reviewer_id] || "Naija Out Administrator"
)}</small>
        <small>${escapeHTML(date)} WAT</small>
      </article>
    `;
  }).join("");
}


async function verifyAndPublishEditedEvent() {
  const editingId = $("editingId").value;

  if (!editingId) {
    throw new Error("Open an existing event before verifying it.");
  }

  const payload = collectFormValues();

  if (!payload.source_url) {
    throw new Error("An official event source URL is required before verification.");
  }

  const event = allEvents.find((item) => item.id === editingId);

  if (!event) {
    throw new Error("Event not found. Please refresh the dashboard.");
  }

  const confirmed = window.confirm(
    `You are confirming that you checked the official source and event details for "${payload.title}". Publish it on the public Naija Out website?`
  );

  if (!confirmed) return;

  // Upload a newly selected cover, if one exists.
  const upload = await uploadEventCover(payload);
  const finalPayload = upload.payload;

  // Save the latest details while keeping the event unpublished.
  const { error: saveError } = await supabaseClient
    .from("events")
    .update({
      ...finalPayload,
      status: "draft",
      verification_status: "pending",
      verified_by: null,
      last_verified_at: null,
      published_by: null,
      published_at: null
    })
    .eq("id", editingId);

  if (saveError) {
    await removeUploadedEventCover(upload.uploadedPath);
    throw new Error(saveError.message);
  }

  // Approval and review-history recording happen together in Supabase.
  const { error: approvalError } = await supabaseClient.rpc("approve_event", {
    p_event_id: editingId
  });

  if (approvalError) {
    await loadEvents();
    throw new Error(approvalError.message);
  }

  clearEventForm();
  await loadEvents();
  goTo("events");

  notify("Event approved, recorded and published successfully.");
}


async function unpublishEvent(id) {
  const event = allEvents.find((item) => item.id === id);
  if (!event || !window.confirm(`Unpublish “${event.title}”? It will disappear from the public website.`)) return;
  const { error } = await supabaseClient.from("events").update({ status: "draft", published_by: null, published_at: null }).eq("id", id);
  if (error) throw new Error(error.message);
  await loadEvents();
  notify("Event unpublished and returned to draft.");
}

async function deleteEvent(id) {
  const event = allEvents.find((item) => item.id === id);
  if (!event || !window.confirm(`Permanently delete “${event.title}”? This cannot be undone.`)) return;
  const { error } = await supabaseClient.from("events").delete().eq("id", id);
  if (error) throw new Error(error.message);
  await loadEvents();
  notify("Event deleted.");
}

$("loginForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = $("loginButton");
  setMessage($("loginMessage"), "");
  setBusy(button, true);
  try {
    const { data, error } = await supabaseClient.auth.signInWithPassword({
      email: $("loginEmail").value.trim(), password: $("loginPassword").value
    });
    if (error) throw error;
    await showDashboard(data.user);
  } catch (error) {
    console.error("Naija Out sign-in:", error);
    setMessage($("loginMessage"), error.message || "Sign-in failed. Please check your details.", "error");
  } finally {
    setBusy(button, false);
  }
});

$("logoutButton").addEventListener("click", async () => {
  const { error } = await supabaseClient.auth.signOut();
  if (error) notify(`Sign-out issue: ${error.message}`);
  currentUser = null;
  allEvents = [];
  showLogin("You have signed out.");
});

document.querySelectorAll("[data-view]").forEach((button) => button.addEventListener("click", () => goTo(button.dataset.view)));
document.querySelectorAll("[data-go]").forEach((button) => button.addEventListener("click", () => {
  if (button.dataset.go === "new") clearEventForm();
  goTo(button.dataset.go);
}));
$("cancelForm").addEventListener("click", () => { clearEventForm(); goTo("events"); });
$("eventTitle").addEventListener("input", () => {
  // Slugs are generated on save, keeping the form focused on event information.
});

$("eventForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = $("saveEventButton");
  setMessage($("formMessage"), "");
  setBusy(button, true);
  try {
    await saveEvent();
  } catch (error) {
    console.error("Naija Out save event:", error);
    setMessage($("formMessage"), error.message || "Could not save this event.", "error");
  } finally {
    setBusy(button, false);
    if (!$("editingId").value) button.innerHTML = 'Save as draft <span>↗</span>';
  }
});

$("resetForm").addEventListener("click", clearEventForm);

// NEW LISTENER
$("verifyPublishButton").addEventListener("click", async () => {
  const button = $("verifyPublishButton");

  setBusy(button, true);

  try {
    await verifyAndPublishEditedEvent();
  } catch (error) {
    console.error("Naija Out verification:", error);
    setMessage(
      $("formMessage"),
      error.message || "Could not verify this event.",
      "error"
    );
  } finally {
    setBusy(button, false);
  }
});

["eventSearch", "statusFilter", "verificationFilter"].forEach((id) => $(id).addEventListener(id === "eventSearch" ? "input" : "change", renderEvents));

$("eventRows").addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const { action, id } = button.dataset;
  try {
    if (action === "edit") editEvent(id);
    if (action === "history") await viewReviewHistory(id);
if (action === "publish") await publishEvent(id);
if (action === "unpublish") await unpublishEvent(id);
if (action === "request-updates") await moderateEvent(id, "needs_update");
if (action === "reject") await moderateEvent(id, "rejected");
if (action === "delete") await deleteEvent(id);
  } catch (error) {
    console.error("Naija Out event action:", error);
    notify(`Action failed: ${error.message}`);
  }
});

$("closeReviewHistory").addEventListener("click", () => {
  $("reviewHistoryPanel").hidden = true;
});
supabaseClient.auth.onAuthStateChange((event, session) => {
  if (event === "SIGNED_OUT") {
    currentUser = null;
    showLogin();
  }
  if (event === "TOKEN_REFRESHED" && session?.user) currentUser = session.user;
});

init();
