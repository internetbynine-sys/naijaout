// Naija Out — Supabase-powered public event discovery
// The publishable key is designed for browser use. Database access is still
// restricted by the project's grants and Row Level Security (RLS) policies.

const SUPABASE_URL = "https://mlrynyrwfieigwnugcvq.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_9Nny3m-FAtGRFbi9hL-SMA_c6ketks3";
// Supabase client for anonymous visitor authentication

// Supabase client for anonymous public visitors
const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      storageKey: "naijaout-public-visitor-auth"
    }
  }
);

// Create or restore a visitor identity
async function ensureAnonymousVisitor() {
  const { data: sessionData, error: sessionError } =
    await supabaseClient.auth.getSession();

  if (sessionError) {
    throw sessionError;
  }

  if (sessionData.session) {
    return sessionData.session.user;
  }

  const { data, error } =
    await supabaseClient.auth.signInAnonymously();

  if (error) {
    throw error;
  }

  return data.user;
}

let visitorUser = null;

const visitorReady = ensureAnonymousVisitor()
  .then((user) => {
    visitorUser = user;
    console.info("Naija Out visitor session ready.");
    return user;
  })
  .catch((error) => {
    console.error("Could not initialise visitor session:", error);
    return null;
  });


const escapeHTML = (value = "") => String(value).replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[char]));

const formatDate = (value) => {
  if (!value) return "Date to be confirmed";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date to be confirmed";
  return new Intl.DateTimeFormat("en-NG", {
    day: "numeric", month: "short", year: "numeric"
  }).format(date);
};

const formatTime = (value) => {
  if (!value) return "Time to be confirmed";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Time to be confirmed";
  return new Intl.DateTimeFormat("en-NG", {
    hour: "numeric", minute: "2-digit", hour12: true
  }).format(date);
};

const formatMoney = (amount, currency = "NGN") => {
  const number = Number(amount);
  if (!Number.isFinite(number)) return "Price to be confirmed";
  try {
    return new Intl.NumberFormat("en-NG", {
      style: "currency", currency, maximumFractionDigits: 0
    }).format(number);
  } catch {
    return `${currency} ${number.toLocaleString("en-NG")}`;
  }
};

const priceLabel = (event) => {
  const min = event.price_min;
  const max = event.price_max;
  if (min === null && max === null) return "Price to be confirmed";
  if (Number(min ?? max) === 0 && Number(max ?? min) === 0) return "Free entry";
  if (min !== null && max !== null && Number(min) !== Number(max)) {
    return `${formatMoney(min, event.currency)} – ${formatMoney(max, event.currency)}`;
  }
  return formatMoney(min ?? max, event.currency);
};

const safeExternalURL = (value) => {
  if (!value) return "";
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
};

function render() {
  const query = $("q").value.trim().toLowerCase();
  const city = $("city").value;
  const category = $("category").value;
  const selectedBudget = $("budget").value;

  const list = events.filter((event) => {
    const matchesCity = city === "all" || event.city === city;
    const matchesCategory = category === "all" || event.category === category;
    const matchesBudget = selectedBudget === "all" || budget(event.price_min ?? event.price_max) === selectedBudget;
    const searchable = [event.title, event.city, event.area, event.category, event.venue_name]
      .filter(Boolean).join(" ").toLowerCase();
    return matchesCity && matchesCategory && matchesBudget && (!query || searchable.includes(query));
  });

  $("count").textContent = `${list.length} verified ${list.length === 1 ? "event" : "events"}`;
  grid.innerHTML = list.map((event, index) => {
    const title = escapeHTML(event.title || "Untitled event");
    const categoryText = escapeHTML(event.category || "Event");
    const cityText = escapeHTML(event.city || "Nigeria");
    const areaText = escapeHTML(event.area || event.venue_name || "Location to be confirmed");
    const visualText = escapeHTML((event.category || "NAIJA OUT").toUpperCase());
    const eventId = escapeHTML(event.id);
    return `<article class="card" tabindex="0" role="button" data-id="${eventId}" aria-label="View ${title}">
  <div class="visual ${index % 6 === 0 ? "" : `v${(index % 6) + 1}`}" aria-hidden="true">
    ${event.cover_image_url
      ? `<img src="${escapeHTML(event.cover_image_url)}" alt="${title} event cover" loading="lazy">`
      : `<em>NO. ${String(index + 1).padStart(2, "0")}</em>
         <strong>${visualText}</strong>
         <small>NAIJA OUT / VERIFIED</small>`
    }
  </div>
  <div class="card-body">
    <div class="meta"><span>${categoryText}</span><span>${cityText}</span></div>
    <h3>${title}</h3>
    <div class="details"><span>◷ ${escapeHTML(formatDate(event.starts_at))} · ${escapeHTML(formatTime(event.starts_at))}</span><span>⌖ ${areaText}${event.city ? `, ${cityText}` : ""}</span></div>
    <div class="foot"><b>${escapeHTML(priceLabel(event))}</b><span>View details ↗</span></div>
  </div>
</article>`;
  }).join("");

  $("empty").hidden = list.length > 0;
  if (list.length === 0) {
    $("empty").querySelector("h3").textContent = events.length ? "No events match those filters." : "New plans are on the way.";
    $("empty").querySelector("p").textContent = events.length
      ? "Try changing your search or filters."
      : "We're preparing verified event listings for Lagos and Abuja. Check back soon.";
  }
}

function showDetail(id) {
  const event = events.find((item) => item.id === id);
  if (!event) return;

  const ticketURL = safeExternalURL(event.ticket_url);
  const address = event.address || [event.venue_name, event.area, event.city].filter(Boolean).join(", ");
  const detailBody = $("detailBody");
  detailBody.innerHTML = `
    <small style="color:var(--lime);letter-spacing:1px">${escapeHTML((event.category || "EVENT").toUpperCase())} / ${escapeHTML((event.city || "NIGERIA").toUpperCase())} / VERIFIED</small>
    <h2>${escapeHTML(event.title || "Untitled event")}</h2>
    <p>${escapeHTML(event.description || "More information about this event will be available soon.")}</p>
    <p><b>Date:</b> ${escapeHTML(formatDate(event.starts_at))}<br>
    <b>Time:</b> ${escapeHTML(formatTime(event.starts_at))}<br>
    <b>Location:</b> ${escapeHTML(address || "To be confirmed")}<br>
    <b>Price:</b> ${escapeHTML(priceLabel(event))}
    ${event.organiser_name ? `<br><b>Organiser:</b> ${escapeHTML(event.organiser_name)}` : ""}</p>
    ${ticketURL ? `<p><a class="cta" href="${escapeHTML(ticketURL)}" target="_blank" rel="noopener noreferrer">Official tickets / event link ↗</a></p>` : ""}`;
  $("detail").showModal();
}

async function loadEvents() {
  $("count").textContent = "Loading verified events…";
  $("empty").hidden = true;

  const select = [
    "id", "title", "slug", "description", "category", "city", "area",
    "venue_name", "address", "venue_id", "starts_at", "ends_at",
    "price_min", "price_max", "currency", "ticket_url", "organiser_name",
    "cover_image_url", "created_at", "updated_at"
  ].join(",");
  
const now = new Date().toISOString();

const params = new URLSearchParams({
  select,
  status: "eq.published",
  verification_status: "eq.verified",
  or: `(starts_at.gte.${now},ends_at.gte.${now})`,
  order: "starts_at.asc"
});


  try {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/events?${params.toString()}`, {
      method: "GET",
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
        Accept: "application/json"
      }
    });

    if (!response.ok) {
      const detail = await response.text();
      throw new Error(`Supabase returned ${response.status}: ${detail}`);
    }

    const data = await response.json();
    events = Array.isArray(data) ? data : [];
    render();
  } catch (error) {
    console.error("Naija Out could not load events:", error);
    events = [];
    $("count").textContent = "Events temporarily unavailable";
    $("empty").hidden = false;
    $("empty").querySelector("h3").textContent = "We couldn't load events just now.";
    $("empty").querySelector("p").textContent = "Please refresh the page in a moment. If the problem continues, our team will investigate the connection.";
  }
}

["q", "city", "category", "budget"].forEach((id) => {
  $(id).addEventListener(id === "q" ? "input" : "change", render);
});

$("clear").addEventListener("click", () => {
  ["q", "city", "category", "budget"].forEach((id) => {
    $(id).value = id === "q" ? "" : "all";
  });
  render();
});

grid.addEventListener("click", (event) => {
  const card = event.target.closest("[data-id]");
  if (card) showDetail(card.dataset.id);
});

grid.addEventListener("keydown", (event) => {
  if ((event.key === "Enter" || event.key === " ") && event.target.matches("[data-id]")) {
    event.preventDefault();
    showDetail(event.target.dataset.id);
  }
});

document.querySelectorAll("[data-cat]").forEach((button) => {
  button.addEventListener("click", () => {
    $("category").value = button.dataset.cat;
    render();
    $("discover").scrollIntoView({ behavior: "smooth" });
  });
});

$("close").addEventListener("click", () => $("detail").close());
$("detail").addEventListener("click", (event) => {
  if (event.target === $("detail")) $("detail").close();
});

loadEvents();
