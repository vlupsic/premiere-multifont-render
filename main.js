/* Multi-Font Render — Premiere Pro UXP panel
 *
 * Premiere's UXP API cannot read or write the text and font of a graphic
 * clip, so this panel does not change fonts. Instead every font already
 * exists on its own text track in the timeline, and each render shows one
 * footage track paired with one text track while hiding all the others.
 *
 * Setup in the timeline, once:
 *   V1 V2 V3   footage
 *   V4 V5 V6   the same text, one track per font
 *
 * Then: V1+V4, V2+V5, V3+V6 -> three files.
 */

const ppro = require("premierepro");
const fsLocal = require("uxp").storage.localFileSystem;

const state = {
  tracks: [],          // [{ index, name, clipCount, wasMuted }]
  outFolderEntry: null, // UXP folder entry — needed to create subfolders
  outFolder: null,      // its native path
  presetFile: null,     // native path
};

/* ---------- logging ---------- */

const logEl = document.getElementById("log");

function log(msg, kind = "") {
  const line = document.createElement("div");
  if (kind) line.className = kind;
  line.textContent = msg;
  logEl.appendChild(line);
  logEl.scrollTop = logEl.scrollHeight;
}

/* ---------- project access ---------- */

async function getSequence() {
  const project = await ppro.Project.getActiveProject();
  if (!project) throw new Error("No project is open.");
  const sequence = await project.getActiveSequence();
  if (!sequence) throw new Error("No sequence is open.");
  return { project, sequence };
}

async function readVideoTracks(sequence) {
  const count = await sequence.getVideoTrackCount();
  const tracks = [];
  for (let i = 0; i < count; i++) {
    const track = await sequence.getVideoTrack(i);
    const items = await track.getTrackItems(ppro.Constants.TrackItemType.CLIP, false);
    tracks.push({
      index: i,
      name: (await track.getName()) || `V${i + 1}`,
      clipCount: items.length,
      wasMuted: await track.isMuted(),
    });
  }
  return tracks;
}

/* Show only the tracks in `keep`; hide the rest. */
async function soloTracks(sequence, keep) {
  const count = await sequence.getVideoTrackCount();
  for (let i = 0; i < count; i++) {
    const track = await sequence.getVideoTrack(i);
    await track.setMute(!keep.includes(i));
  }
}

/* Put the timeline back exactly as the user left it. */
async function restoreTracks(sequence) {
  for (const t of state.tracks) {
    const track = await sequence.getVideoTrack(t.index);
    await track.setMute(t.wasMuted);
  }
}

/* ---------- export ---------- */

/* ExportType.IMMEDIATELY renders inside Premiere and resolves once the file
 * is written. That is what makes a batch possible: queueing to Media Encoder
 * would render every job against whatever state the timeline ends up in, so
 * all outputs would show the same track. */
async function exportSequence(sequence, outputFile) {
  const manager = await ppro.EncoderManager.getManager();
  return await manager.exportSequence(
    sequence,
    ppro.Constants.ExportType.IMMEDIATELY,
    outputFile,
    state.presetFile
  );
}

/* ---------- UI ---------- */

function trackOptions(selected) {
  return state.tracks
    .map(
      (t) =>
        `<option value="${t.index}"${t.index === selected ? " selected" : ""}>` +
        `${t.name} (${t.clipCount})</option>`
    )
    .join("");
}

function addRow(footage, text, suffix) {
  const tr = document.createElement("tr");
  tr.innerHTML =
    `<td class="tight"><input type="checkbox" data-role="on" checked></td>` +
    `<td><select data-role="footage">${trackOptions(footage)}</select></td>` +
    `<td><select data-role="text">${trackOptions(text)}</select></td>` +
    `<td><input type="text" data-role="suffix" value="${suffix || ""}" placeholder="font name"></td>`;
  document.getElementById("jobs").appendChild(tr);
}

/* Split the tracks down the middle: lower half footage, upper half text. */
function autoPair() {
  document.getElementById("jobs").innerHTML = "";
  const n = state.tracks.length;
  if (n < 2) {
    log("Need at least two video tracks to pair.", "e");
    return;
  }
  const half = Math.floor(n / 2);
  for (let i = 0; i < half; i++) {
    addRow(state.tracks[i].index, state.tracks[half + i].index, state.tracks[half + i].name);
  }
  log(`Paired ${half} footage tracks with ${half} text tracks.`, "s");
}

function collectJobs() {
  return Array.from(document.querySelectorAll("#jobs tr"))
    .filter((tr) => tr.querySelector('[data-role="on"]').checked)
    .map((tr, i) => ({
      footage: Number(tr.querySelector('[data-role="footage"]').value),
      text: Number(tr.querySelector('[data-role="text"]').value),
      suffix: tr.querySelector('[data-role="suffix"]').value.trim() || `take${i + 1}`,
    }));
}

function refreshRunButton() {
  document.getElementById("btn-run").disabled =
    !state.tracks.length || !state.outFolder || !state.presetFile;
}

function safeName(s) {
  return s.replace(/[^\w\-]+/g, "_");
}

/* Create a subfolder inside `parent`, or return it if it already exists. */
async function ensureFolder(parent, name) {
  try {
    return await parent.createFolder(name);
  } catch (e) {
    const entry = await parent.getEntry(name);
    if (entry && entry.isFolder) return entry;
    throw new Error(`Could not create folder "${name}".`);
  }
}

/* ---------- handlers ---------- */

document.getElementById("btn-scan").onclick = async () => {
  try {
    const { sequence } = await getSequence();
    document.getElementById("seq-name").textContent = await sequence.name;
    state.tracks = await readVideoTracks(sequence);
    document.getElementById("jobs").innerHTML = "";
    autoPair();
    refreshRunButton();
    log(`Read ${state.tracks.length} video tracks.`, "s");
  } catch (err) {
    log(err.message, "e");
  }
};

document.getElementById("btn-add").onclick = () => {
  if (!state.tracks.length) return log("Read the tracks first.", "e");
  addRow(state.tracks[0].index, state.tracks[state.tracks.length - 1].index, "");
};

document.getElementById("btn-auto").onclick = () => {
  if (!state.tracks.length) return log("Read the tracks first.", "e");
  autoPair();
};

document.getElementById("btn-folder").onclick = async () => {
  const folder = await fsLocal.getFolder();
  if (!folder) return;
  state.outFolderEntry = folder;
  state.outFolder = folder.nativePath;
  document.getElementById("folder-path").textContent = state.outFolder;
  refreshRunButton();
};

document.getElementById("btn-preset").onclick = async () => {
  const file = await fsLocal.getFileForOpening({ types: ["epr"] });
  if (!file) return;
  state.presetFile = file.nativePath;
  document.getElementById("preset-path").textContent = state.presetFile;
  refreshRunButton();
};

document.getElementById("btn-run").onclick = async () => {
  const btn = document.getElementById("btn-run");
  btn.disabled = true;

  let sequence = null;
  try {
    let project = null;
    ({ project, sequence } = await getSequence());
    const prefix = document.getElementById("prefix").value.trim() || (await sequence.name);
    const jobs = collectJobs();
    if (!jobs.length) throw new Error("No render rows are ticked.");

    /* <chosen folder>/<project name>/<NN_render name>/<file>.mp4 */
    const projectName = safeName((await project.name).replace(/\.prproj$/i, ""));
    const projectFolder = await ensureFolder(state.outFolderEntry, projectName);
    const sep = state.outFolder.includes("\\") ? "\\" : "/";

    for (let i = 0; i < jobs.length; i++) {
      const job = jobs[i];
      if (job.footage === job.text) {
        log(`[${i + 1}/${jobs.length}] skipped: footage and text are the same track`, "e");
        continue;
      }

      log(`[${i + 1}/${jobs.length}] ${job.suffix}`, "d");
      await soloTracks(sequence, [job.footage, job.text]);

      const ordinal = String(i + 1).padStart(2, "0");
      const renderName = `${ordinal}_${safeName(job.suffix)}`;
      const renderFolder = await ensureFolder(projectFolder, renderName);
      const outPath =
        `${renderFolder.nativePath}${sep}${safeName(prefix)}_${safeName(job.suffix)}.mp4`;

      const done = await exportSequence(sequence, outPath);
      log(done ? `      ${outPath}` : "      export failed", done ? "s" : "e");
    }

    log("Done.", "s");
  } catch (err) {
    log(err.message, "e");
  } finally {
    if (sequence) {
      try {
        await restoreTracks(sequence);
      } catch (e) {
        log("Could not restore track visibility.", "e");
      }
    }
    btn.disabled = false;
  }
};
