import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import { equalTo, getDatabase, onValue, orderByChild, push, query, ref, serverTimestamp, set } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";

const firebaseConfig = {
  apiKey: "AIzaSyArMXfbrH3XqHXiOYkHXoubuhFIziPIBCQ",
  authDomain: "dimu-wedding-invitation-2026.firebaseapp.com",
  databaseURL: "https://dimu-wedding-invitation-2026-default-rtdb.firebaseio.com",
  projectId: "dimu-wedding-invitation-2026",
  storageBucket: "dimu-wedding-invitation-2026.firebasestorage.app",
  messagingSenderId: "857124892462",
  appId: "1:857124892462:web:114eb7563e8295569094bf"
};

const uploadingWorkerEndpoint = ["localhost", "127.0.0.1"].includes(location.hostname)
  ? "http://127.0.0.1:8787/upload"
  : "https://api.dimu.me/upload";

const firebaseApp = initializeApp(firebaseConfig);
const database = getDatabase(firebaseApp);
let languageMessages = {};

const supportedLanguages = ['ar', 'en'];
let lang = (navigator.languages?.length ? navigator.languages : [navigator.language || 'en'])
  .map((language) => language.split('-')[0].toLowerCase())
  .find((language) => supportedLanguages.includes(language)) || 'en';
const musicUrl = `./assets/sounds/music-${Math.round(Math.random() * 4) + 1}.mp3`;
let audioContext;
let localizationRequest = 0;
let countdownIntervalId = null;



// Reset scroll position to top on page load
window.scrollTo({ top: 0 });

// Initialize the app
localize();
connectLanguageSwitcher();
connectRsvpForm();
connectInstallPrompt();
listenForApprovedMessages();


const introVideoWrapper = document.querySelector(".intro-video"),
  introVideo = introVideoWrapper.querySelector("video");

introVideoWrapper.addEventListener("click", () => {
  audioContext = new AudioContext();
  audioContext.resume().catch((error) => {
    console.error("Unable to start background audio:", error);
  });
  observeWindowVisibilityChange();

  introVideo.play();

  setTimeout(async () => {
    document.body.classList.remove("no-overflow");
    introVideoWrapper.classList.add('fade-out');
    startFallingDecorations();

    const music = await fetchBackgroundMusic();
    startAnimation();
    music.start()

    setTimeout(() => {
      introVideoWrapper.remove();
      startAutoScroll({ speed: .8, pauseOnInput: true });
    }, 5000)
  }, 5000);


}, { once: true });

async function fetchBackgroundMusic() {
  try {
    const response = await fetch(musicUrl);
    if (!response.ok) {
      throw new Error(`Music request failed with status ${response.status}`);
    }
    const musicBuffer = await audioContext.decodeAudioData(await response.arrayBuffer());
    const musicSource = audioContext.createBufferSource();
    musicSource.buffer = musicBuffer;
    musicSource.loop = true;
    musicSource.connect(audioContext.destination);
    return musicSource;
  } catch (error) {
    console.error("Unable to play background music:", error);
  }
}


// Localizing
function localize(selectedLanguage = lang) {
  lang = selectedLanguage;
  const request = ++localizationRequest;
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  fetch(`./languages/${lang}.json`)
    .then((response) => {
      if (!response.ok) throw new Error(`Language request failed with status ${response.status}`);
      return response.json();
    })
    .then((data) => {
      if (request === localizationRequest) localizeTexts(data);
    })
    .catch((error) => console.error("Unable to load language:", error));
}

function localizeTexts(data) {
  languageMessages = data;
  connectCountdown();
  document.querySelectorAll('[data-lang]').forEach((node) => {
    const langkey = node.getAttribute('data-lang');
    if (data[langkey] !== undefined) node.textContent = data[langkey];
  })
}

function connectLanguageSwitcher() {
  const button = document.querySelector(".language-switch");
  if (!button) return;

  button.addEventListener("click", () => {
    const nextLanguage = lang === "ar" ? "en" : "ar";
    localize(nextLanguage);
  });
}

function listenForApprovedMessages() {
  const list = document.querySelector(".congts__list");
  const status = document.querySelector(".congts__status");
  if (!list || !status) return;

  const approvedMessages = query(ref(database, "rsvps"), orderByChild("approved"), equalTo(true));

  onValue(approvedMessages, (snapshot) => {
    let records = [];
    snapshot.forEach((record) => {
      records.push(record.val());
    });
    records.sort((first, second) => (second.timestamp || 0) - (first.timestamp || 0));
    list.replaceChildren(...records.map(createMessageItem));
    status.textContent = records.length
      ? ""
      : languageMessages["messages-empty"] || "No approved messages yet.";
  }, (error) => {
    console.error("Unable to load approved messages:", error);
    list.replaceChildren();
    status.textContent = languageMessages["messages-error"] || "Unable to load messages right now.";
  });
}

function createMessageItem(record) {
  const item = document.createElement("li");
  const avatar = document.createElement("span");
  const username = document.createElement("b");
  const message = document.createElement("p");
  message.dir = "auto";
  const name = typeof record?.username === "string" ? record.username.trim() : "";

  item.className = "congts__item";
  avatar.className = "congts__avatar";
  avatar.textContent = Array.from(name.split(/\s+/).slice(0, 2), (part) => Array.from(part)[0] || "").join(".");
  username.textContent = name;
  message.textContent = typeof record?.message === "string" ? record.message : "";
  item.append(avatar, username, message);

  return item;
}

function connectInstallPrompt() {
  const installButton = document.querySelector(".install-app-button");
  if (!installButton) return;

  let deferredPrompt = null;

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event;
    installButton.classList.remove("hide");
  });

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    installButton.classList.add("hide");
  });

  installButton.addEventListener("click", async () => {
    if (!deferredPrompt) {
      return;
    }

    const prompt = deferredPrompt;
    deferredPrompt = null;
    await prompt.prompt();
    const choice = await prompt.userChoice;
    if (choice.outcome === "accepted") installButton.classList.add("hide");
  });
}

function connectRsvpForm() {
  const form = document.querySelector("#rsvp-form");
  const status = form?.querySelector(".rsvp-status");
  const messageField = form?.querySelector('textarea[name="message"]');

  const resizeMessageField = () => {
    if (!messageField) return;

    messageField.style.height = "auto";
    messageField.style.height = `${messageField.scrollHeight}px`;
  };

  messageField?.addEventListener("input", resizeMessageField);
  resizeMessageField();

  form?.addEventListener("submit", async (event) => {
    event.preventDefault();

    const username = form.elements.namedItem("name").value.trim();
    const message = form.elements.namedItem("message").value.trim();
    const rsvp = event.submitter?.value;
    const buttons = form.querySelectorAll('button[type="submit"]');

    if (!username || !message || !["yes", "no"].includes(rsvp)) {
      status.textContent = languageMessages["rsvp-error-message"] || "Please complete the form and choose an RSVP option.";
      return;
    }

    buttons.forEach((button) => { button.disabled = true; });
    status.textContent = "";

    try {
      const recordRef = push(ref(database, "rsvps"));
      await set(recordRef, {
        id: recordRef.key,
        timestamp: serverTimestamp(),
        username,
        message,
        approved: false,
        rsvp
      });
      status.textContent = languageMessages["rsvp-success-message"] || "Thank you for your RSVP!";
      form.reset();
      resizeMessageField();
    } catch (error) {
      console.error("Unable to submit RSVP:", error);
      status.textContent = languageMessages["rsvp-error-message"] || "There was an error submitting your RSVP.";
    } finally {
      buttons.forEach((button) => { button.disabled = false; });
    }
  });
}


function startAutoScroll({ speed = 2, pauseOnInput = true } = {}) {
  let rafId = null;
  let paused = false;
  let inputFocused = false;
  let lastTimestamp = null;

  function step(timestamp) {
    if (!paused && !inputFocused) {
      const elapsed = lastTimestamp === null ? 1000 / 60 : Math.min(timestamp - lastTimestamp, 100);
      window.scrollBy(0, speed * elapsed / (1000 / 60));
      const reachedBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 1;
      if (reachedBottom) {
        stop();
        return;
      }
    }
    lastTimestamp = timestamp;
    rafId = requestAnimationFrame(step);
  }

  function pauseTemporarily() {
    if (!pauseOnInput) return;
    paused = true;
    clearTimeout(pauseTemporarily._timer);
    pauseTemporarily._timer = setTimeout(() => {
      paused = false;
    }, 2000);
  }

  function trackInputFocus(event) {
    if (!event.target.matches("input, textarea")) return;
    inputFocused = event.type === "focusin" ||
      (event.relatedTarget instanceof Element && event.relatedTarget.matches("input, textarea"));
  }

  function stop() {
    paused = true;
    clearTimeout(pauseTemporarily._timer);
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    window.removeEventListener("wheel", pauseTemporarily);
    window.removeEventListener("touchstart", pauseTemporarily);
    document.removeEventListener("focusin", trackInputFocus);
    document.removeEventListener("focusout", trackInputFocus);
    document.documentElement.classList.remove("auto-scrolling");
  }

  document.documentElement.classList.add("auto-scrolling");

  if (pauseOnInput) {
    window.addEventListener("wheel", pauseTemporarily, { passive: true });
    window.addEventListener("touchstart", pauseTemporarily, { passive: true });
    document.addEventListener("focusin", trackInputFocus);
    document.addEventListener("focusout", trackInputFocus);
  }

  rafId = requestAnimationFrame(step);
  return { stop, pause: () => (paused = true), resume: () => (paused = false) };
}

// function initSlideshow() {
//   new Splide(".splide", {
//     type: "loop",
//     rewind: true,
//     perPage: 1,
//     perMove: 1,
//     direction: lang === 'ar' ? 'rtl' : 'ltr',
//     autoplay: true,
//     autoPlay: true
//   }).mount();
// }


function startAnimation() {
  applyAnimation("img.invt-ayah", "fadeInUp");
  applyAnimation(".invt-msg", "fadeInUp");
  applyAnimation(".invt-logo", "fadeIn");
  applyAnimation(".invt-groom, .invt-bride", "fadeIn");
  applyAnimation("span.invt-date", "fadeInUp");
  applyAnimation(".invt-portrait", "fadeIn");
}

function startFallingDecorations() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const hero = document.querySelector(".hero-section");
  if (!hero) return;

  const layer = document.createElement("div");
  const colors = [
    { fill: "#e9c3b8", vein: "#c99890" },
    { fill: "#d98f94", vein: "#a95a68" }
  ];
  const particleCount = 14;
  layer.className = "falling-decorations";
  layer.setAttribute("aria-hidden", "true");
  hero.append(layer);

  function addParticle() {
    const particle = document.createElement("span");
    const color = colors[Math.floor(Math.random() * colors.length)];
    const width = 9 + Math.random() * 10;
    const duration = 12 + Math.random() * 8;
    const petal = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const body = document.createElementNS("http://www.w3.org/2000/svg", "path");
    const vein = document.createElementNS("http://www.w3.org/2000/svg", "path");

    particle.className = "falling-decoration";
    petal.setAttribute("viewBox", "0 0 20 28");
    petal.setAttribute("width", "100%");
    petal.setAttribute("height", "100%");
    body.setAttribute("d", "M10 0C18 6 20 18 10 28 0 18 2 6 10 0Z");
    body.setAttribute("fill", color.fill);
    vein.setAttribute("d", "M10 3C14 9 14 19 10 26");
    vein.setAttribute("fill", "none");
    vein.setAttribute("stroke", color.vein);
    vein.setAttribute("stroke-width", "1");
    petal.append(body, vein);
    particle.append(petal);
    particle.style.left = `${Math.random() * 100}%`;
    particle.style.width = `${width}px`;
    particle.style.height = `${width * 1.4}px`;
    particle.style.setProperty("--fall-duration", `${duration}s`);
    particle.style.setProperty("--sway", `${20 + Math.random() * 25}px`);
    particle.style.animationDelay = `${-Math.random() * duration}s`;
    layer.append(particle);
  }

  for (let index = 0; index < particleCount; index += 1) addParticle();
}

function applyAnimation(nodes, animation) {
  try {
    document.querySelectorAll(nodes).forEach(el => el.style.animationName = animation);
  }
  catch (e) { console.log(e, nodes, animation); }
}


function observeWindowVisibilityChange() {
  document.addEventListener("visibilitychange", () => {
    const stateChange = document.hidden
      ? audioContext.suspend()
      : audioContext.resume();
    stateChange.catch((error) => {
      console.error("Unable to update background audio state:", error);
    });
  });
}



let heicConverterPromise;

function connectCountdown() {
  const countdown = document.querySelector(".countdown");
  if (!countdown) return;
  if (countdownIntervalId !== null) clearInterval(countdownIntervalId);
  countdown.replaceChildren();

  const targetTime = new Date("2026-12-26T19:00:00+02:00").getTime();
  const labels = ["countdown-days", "countdown-hours", "countdown-minutes", "countdown-seconds"]
    .map((key) => languageMessages[key]);
  const units = labels.map((label) => {
    const item = document.createElement("div");
    const value = document.createElement("span");
    const name = document.createElement("small");

    item.className = "countdown__unit";
    value.className = "countdown__value";
    name.className = "countdown__label";
    name.textContent = label;
    item.append(value, name);
    countdown.append(item);

    return value;
  });

  countdown.classList.add("countdown__timer");
  countdown.setAttribute("role", "timer");
  countdown.setAttribute("aria-label", languageMessages["countdown-aria-label"]);

  function updateCountdown() {
    const remaining = targetTime - Date.now();
    if (remaining <= 0) {
      countdown.textContent = languageMessages["countdown-started"];
      clearInterval(countdownIntervalId);
      countdownIntervalId = null;
      return;
    }

    const seconds = Math.floor(remaining / 1000);
    const values = [
      Math.floor(seconds / 86400),
      Math.floor((seconds % 86400) / 3600),
      Math.floor((seconds % 3600) / 60),
      seconds % 60
    ];
    values.forEach((value, index) => {
      units[index].textContent = value.toLocaleString(lang, { minimumIntegerDigits: 2 });
    });
  }

  countdownIntervalId = setInterval(updateCountdown, 1000);
  updateCountdown();
}

function loadHeicConverter() {
  if (typeof window.heic2any === "function") return Promise.resolve(window.heic2any);
  if (!heicConverterPromise) {
    heicConverterPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js";
      script.onload = () => typeof window.heic2any === "function"
        ? resolve(window.heic2any)
        : reject(new Error("HEIC converter did not load"));
      script.onerror = () => reject(new Error("Unable to load HEIC converter"));
      document.head.append(script);
    });
  }
  return heicConverterPromise;
}

function isHeicFile(file) {
  return /\.(heic|heif)$/i.test(file.name) || /^image\/hei[cf]/i.test(file.type);
}

async function convertHeicToJpeg(file) {
  const heic2any = await loadHeicConverter();
  const converted = await heic2any({ blob: file, toType: "image/jpeg", quality: 0.9 });
  const jpegBlob = Array.isArray(converted) ? converted[0] : converted;
  if (!(jpegBlob instanceof Blob)) throw new Error("HEIC conversion returned no image");

  const filename = file.name.replace(/\.[^.]*$/, "") || file.name;
  return new File([jpegBlob], `${filename}.jpg`, {
    type: "image/jpeg",
    lastModified: file.lastModified
  });
}

document.getElementById("file-input").addEventListener("change", async (event) => {
  const files = event.target.files;
  if (!files || files.length === 0) return;

  await Promise.all(Array.from(files, async (file) => {
    const thumbnail = createUploadThumbnail(file);

    try {
      if (isHeicFile(file)) setUploadState(thumbnail, "preparing");
      else setUploadPreview(thumbnail, file);

      const uploadFile = isHeicFile(file) ? await convertHeicToJpeg(file) : file;
      if (uploadFile !== file) setUploadPreview(thumbnail, uploadFile);

      setUploadProgress(thumbnail, 0);
      const result = await uploadPhotoToDrive(
        uploadFile,
        uploadingWorkerEndpoint,
        (percent) => setUploadProgress(thumbnail, percent)
      );
      setUploadState(thumbnail, "complete");
      console.log("Photo uploaded successfully:", result);
    } catch (error) {
      setUploadState(thumbnail, "failed");
      console.error("Error uploading photo:", error);
    }
  }));
});

function createUploadThumbnail(file) {
  const container = document.querySelector(".uploading-thumbs");
  const item = document.createElement("div");
  const media = document.createElement("div");
  const preview = document.createElement("img");
  const filename = document.createElement("span");
  const progress = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const track = document.createElementNS("http://www.w3.org/2000/svg", "circle");
  const progressStroke = document.createElementNS("http://www.w3.org/2000/svg", "circle");
  const complete = document.createElement("span");
  const checkmark = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const checkmarkPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
  const status = document.createElement("span");

  item.className = "uploading-thumb";
  media.className = "uploading-thumb__media";
  preview.className = "uploading-thumb__preview";
  preview.alt = "";
  preview.setAttribute("aria-hidden", "true");
  filename.className = "uploading-thumb__name";
  filename.textContent = file.name;
  progress.classList.add("uploading-thumb__progress");
  progress.setAttribute("viewBox", "0 0 36 36");
  progress.setAttribute("aria-hidden", "true");
  track.setAttribute("cx", "18");
  track.setAttribute("cy", "18");
  track.setAttribute("r", "15");
  track.classList.add("uploading-thumb__progress-track");
  progressStroke.setAttribute("cx", "18");
  progressStroke.setAttribute("cy", "18");
  progressStroke.setAttribute("r", "15");
  progressStroke.setAttribute("pathLength", "100");
  progressStroke.setAttribute("stroke-dasharray", "100 100");
  progressStroke.setAttribute("stroke-dashoffset", "100");
  progressStroke.classList.add("uploading-thumb__progress-value");
  progress.append(track, progressStroke);
  complete.className = "uploading-thumb__complete";
  complete.setAttribute("aria-hidden", "true");
  checkmark.setAttribute("viewBox", "0 0 24 24");
  checkmarkPath.setAttribute("d", "m5 12 4.5 4.5L19 7");
  checkmark.append(checkmarkPath);
  complete.append(checkmark);
  media.append(preview, progress, complete);
  status.className = "uploading-thumb__status";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  item.append(media, filename, status);
  container?.append(item);

  return { item, preview, progress: progressStroke, status };
}

function setUploadPreview(thumbnail, file) {
  if (!file.type.startsWith("image/")) return;
  thumbnail.preview.src = URL.createObjectURL(file);
}

function setUploadState(thumbnail, state) {
  const messages = {
    preparing: "upload-progress-preparing",
    complete: "upload-progress-complete",
    failed: "upload-progress-failed"
  };
  thumbnail.item.dataset.state = state;
  thumbnail.status.textContent = languageMessages[messages[state]] || state;
  if (state === "complete") thumbnail.progress.setAttribute("stroke-dashoffset", "0");
}

function setUploadProgress(thumbnail, percent) {
  const roundedPercent = Math.round(percent);
  thumbnail.item.dataset.state = "uploading";
  thumbnail.progress.setAttribute("stroke-dashoffset", String(100 - roundedPercent));
  thumbnail.status.textContent = `${languageMessages["upload-progress-uploading"] || "Uploading"} ${roundedPercent.toLocaleString(lang)}%`;
}




function uploadPhotoToDrive(file, workerEndpoint, onProgress) {
  const formData = new FormData();
  formData.append("photo", file);

  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", workerEndpoint);
    request.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable) onProgress((event.loaded / event.total) * 100);
    });
    request.addEventListener("load", () => {
      let payload;
      try {
        payload = JSON.parse(request.responseText);
      } catch {
        reject(new Error("Invalid server response"));
        return;
      }

      if (request.status < 200 || request.status >= 300) {
        reject(new Error(payload.error || "Upload failed"));
        return;
      }
      resolve(payload);
    });
    request.addEventListener("error", () => reject(new Error("Network error during upload")));
    request.addEventListener("abort", () => reject(new Error("Upload was cancelled")));
    request.send(formData);
  });
}