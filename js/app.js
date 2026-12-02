const $ = id => document.getElementById(id);
const DB_NAME = "MyGalleryDB";
const STORE = "photos";
let db, currentPhoto = null, currentPage = "photos", currentFilter = "all";
let currentObjectURL = null, editorURL = null, deferredInstall = null;
let rotation = 0, sortNewest = true;

function notify(message) {
  const el = $("toastMessage");
  el.textContent = message;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 2400);
}

function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE)) {
        const store = database.createObjectStore(STORE, {keyPath:"id", autoIncrement:true});
        store.createIndex("createdAt", "createdAt");
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
function allPhotos() {
  return new Promise((resolve,reject) => {
    const request = db.transaction(STORE).objectStore(STORE).getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
function savePhoto(photo) {
  return new Promise((resolve,reject) => {
    const tx = db.transaction(STORE,"readwrite");
    const req = tx.objectStore(STORE).put(photo);
    req.onsuccess = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
  });
}
function addPhoto(photo) {
  return new Promise((resolve,reject) => {
    const tx = db.transaction(STORE,"readwrite");
    const req = tx.objectStore(STORE).add(photo);
    req.onsuccess = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
  });
}
function getPhoto(id) {
  return new Promise(resolve => {
    const req = db.transaction(STORE).objectStore(STORE).get(Number(id));
    req.onsuccess = () => resolve(req.result);
  });
}
function removePhoto(id) {
  return new Promise(resolve => {
    const tx = db.transaction(STORE,"readwrite");
    tx.objectStore(STORE).delete(Number(id));
    tx.oncomplete = resolve;
  });
}
function makeURL(blob) { return URL.createObjectURL(blob); }

async function render() {
  const photos = await allPhotos();
  const active = photos.filter(p => !p.deleted);
  const trash = photos.filter(p => p.deleted);
  const query = $("searchInput").value.toLowerCase().trim();
  let list = active;

  if (currentPage === "favorites") list = active.filter(p => p.favorite);
  else if (currentPage === "trash") list = trash;
  else if (currentPage === "albums") list = active.filter(p => p.album);
  else if (currentFilter === "favorites") list = active.filter(p => p.favorite);
  else if (currentFilter === "recent") list = active.filter(p => Date.now()-p.createdAt < 7*86400000);
  else if (currentFilter === "videos") list = active.filter(p => p.type.startsWith("video"));

  if (query) list = list.filter(p => p.name.toLowerCase().includes(query));
  list.sort((a,b) => sortNewest ? b.createdAt-a.createdAt : a.name.localeCompare(b.name));

  $("pageTitle").textContent = ({photos:"All Photos",albums:"Albums",favorites:"Favorites",trash:"Trash"})[currentPage];
  $("gridHeading").textContent = currentPage === "trash" ? "Deleted items" : "Your photos";
  $("photoCount").textContent = `${list.length} ${list.length === 1 ? "item":"items"}`;
  $("photoGrid").innerHTML = "";
  $("emptyState").classList.toggle("show", list.length === 0);
  $("albumsSection").hidden = currentPage !== "photos" && currentPage !== "albums";
  $("filterRow").hidden = currentPage !== "photos";

  for (const p of list) {
    const card = document.createElement("div");
    card.className = "photo-card";
    card.dataset.id = p.id;
    const url = makeURL(p.blob);
    const media = p.type.startsWith("video")
      ? `<video src="${url}" muted preload="metadata"></video><span class="video-mark"><i class="bi bi-play-circle-fill"></i></span>`
      : `<img src="${url}" loading="lazy" alt="">`;
    card.innerHTML = media + (p.favorite ? '<span class="heart-mark"><i class="bi bi-heart-fill"></i></span>' : "");
    card.addEventListener("click", () => openViewer(p.id));
    $("photoGrid").appendChild(card);
  }
  await renderAlbums(active);
}

async function renderAlbums(photos) {
  const names = [...new Set(photos.map(p=>p.album).filter(Boolean))];
  $("albumList").innerHTML = "";
  names.forEach(name => {
    const count = photos.filter(p=>p.album===name).length;
    const button = document.createElement("button");
    button.className = "album-card";
    button.innerHTML = `<i class="bi bi-folder-fill"></i><span></span>`;
    button.querySelector("span").textContent = name;
    const small = document.createElement("small");
    small.textContent = `${count} items`;
    button.querySelector("span").appendChild(small);
    button.addEventListener("click", async () => {
      const all = await allPhotos();
      const selected = all.filter(p=>!p.deleted && p.album===name);
      $("pageTitle").textContent = name;
      $("photoGrid").innerHTML = "";
      $("emptyState").classList.toggle("show",!selected.length);
      selected.forEach(p => {
        const card=document.createElement("div");card.className="photo-card";
        const url=makeURL(p.blob);
        card.innerHTML=p.type.startsWith("video")?`<video src="${url}" muted></video>`:`<img src="${url}" alt="">`;
        card.onclick=()=>openViewer(p.id);
        $("photoGrid").appendChild(card);
      });
      $("gridHeading").textContent=name;
      $("albumsSection").hidden=true;
      $("filterRow").hidden=true;
    });
    $("albumList").appendChild(button);
  });
}

async function importFiles(files) {
  const valid = [...files].filter(f=>f.type.startsWith("image/")||f.type.startsWith("video/"));
  if (!valid.length) return notify("Please select image or video files.");
  let count=0;
  for (const file of valid) {
    await addPhoto({name:file.name,type:file.type,blob:file,createdAt:Date.now(),favorite:false,album:"",deleted:false});
    count++;
  }
  notify(`${count} file(s) imported successfully.`);
  currentPage="photos";currentFilter="all";
  updateNav();render();
}

async function openViewer(id) {
  currentPhoto=await getPhoto(id);
  if (!currentPhoto) return;
  if(currentObjectURL)URL.revokeObjectURL(currentObjectURL);
  currentObjectURL=makeURL(currentPhoto.blob);
  $("viewerName").textContent=currentPhoto.name;
  $("viewerStage").innerHTML="";
  if(currentPhoto.type.startsWith("video")){
    const video=document.createElement("video");video.src=currentObjectURL;video.controls=true;video.autoplay=true;
    $("viewerStage").appendChild(video);
    $("editBtn").hidden=true;
  } else {
    const img=document.createElement("img");img.src=currentObjectURL;img.alt=currentPhoto.name;
    $("viewerStage").appendChild(img);$("editBtn").hidden=false;
  }
  $("favoriteBtn").innerHTML=`<i class="bi bi-heart${currentPhoto.favorite?"-fill":""}"></i><span>${currentPhoto.favorite?"Favorited":"Favorite"}</span>`;
  $("deleteBtn").innerHTML=currentPhoto.deleted?'<i class="bi bi-arrow-counterclockwise"></i><span>Restore</span>':'<i class="bi bi-trash3"></i><span>Delete</span>';
  $("viewer").hidden=false;
}
function closeViewer() {
  $("viewer").hidden=true;
  if(currentObjectURL)URL.revokeObjectURL(currentObjectURL);
  currentObjectURL=null;currentPhoto=null;render();
}
function updateNav() {
  document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.page===currentPage));
}
async function createAlbum() {
  const name=prompt("Enter album name:");
  if(!name||!name.trim())return;
  const photos=(await allPhotos()).filter(p=>!p.deleted);
  const unassigned=photos.filter(p=>!p.album);
  if(!unassigned.length){notify("Import photos first. You can assign them to albums from the viewer.");return;}
  const selected=prompt(`Assign all ${unassigned.length} unassigned photos to "${name.trim()}"? Type YES to confirm.`);
  if(selected!=="YES")return;
  for(const p of unassigned){p.album=name.trim();await savePhoto(p);}
  notify("Album created.");render();
}
async function toggleFavorite() {
  if(!currentPhoto)return;
  currentPhoto.favorite=!currentPhoto.favorite;
  await savePhoto(currentPhoto);
  $("favoriteBtn").innerHTML=`<i class="bi bi-heart${currentPhoto.favorite?"-fill":""}"></i><span>${currentPhoto.favorite?"Favorited":"Favorite"}</span>`;
  notify(currentPhoto.favorite?"Added to Favorites":"Removed from Favorites");
}
async function deleteOrRestore() {
  if(!currentPhoto)return;
  if(currentPhoto.deleted){currentPhoto.deleted=false;await savePhoto(currentPhoto);notify("Photo restored.");}
  else{currentPhoto.deleted=true;await savePhoto(currentPhoto);notify("Moved to Trash.");}
  closeViewer();
}
async function sharePhoto() {
  if(!currentPhoto)return;
  const file=new File([currentPhoto.blob],currentPhoto.name,{type:currentPhoto.type});
  try {
    if(navigator.canShare&&navigator.canShare({files:[file]}))await navigator.share({files:[file],title:currentPhoto.name});
    else {const a=document.createElement("a");a.href=makeURL(currentPhoto.blob);a.download=currentPhoto.name;a.click();notify("Sharing not supported. Downloaded instead.");}
  } catch(e){if(e.name!=="AbortError")notify("Unable to share this file.");}
}
function openEditor() {
  if(!currentPhoto||!currentPhoto.type.startsWith("image/"))return;
  editorURL=makeURL(currentPhoto.blob);
  $("editPreview").src=editorURL;
  ["brightness","contrast","saturation"].forEach(id=>$(id).value=100);
  rotation=0;applyEditor();$("editor").hidden=false;
}
function applyEditor() {
  const b=+$("brightness").value,c=+$("contrast").value,s=+$("saturation").value;
  $("brightnessValue").textContent=b+"%";$("contrastValue").textContent=c+"%";$("saturationValue").textContent=s+"%";
  $("editPreview").style.filter=`brightness(${b}%) contrast(${c}%) saturate(${s}%)`;
  $("editPreview").style.transform=`rotate(${rotation}deg)`;
}
async function saveEditedCopy() {
  if(!currentPhoto)return;
  const img=new Image();img.src=editorURL;
  await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;});
  const canvas=document.createElement("canvas");
  const sideways=Math.abs(rotation)%180===90;
  canvas.width=sideways?img.naturalHeight:img.naturalWidth;
  canvas.height=sideways?img.naturalWidth:img.naturalHeight;
  const ctx=canvas.getContext("2d");
  ctx.translate(canvas.width/2,canvas.height/2);
  ctx.rotate(rotation*Math.PI/180);
  ctx.filter=`brightness(${$("brightness").value}%) contrast(${$("contrast").value}%) saturate(${$("saturation").value}%)`;
  ctx.drawImage(img,-img.naturalWidth/2,-img.naturalHeight/2);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",.92));
  if(!blob)return notify("Could not export edited image.");
  await addPhoto({name:"edited-"+currentPhoto.name.replace(/\.[^.]+$/,"")+".jpg",type:"image/jpeg",blob,createdAt:Date.now(),favorite:false,album:currentPhoto.album||"",deleted:false});
  if(editorURL)URL.revokeObjectURL(editorURL);
  editorURL=null;$("editor").hidden=true;
  notify("Edited copy saved to gallery.");render();
}
async function clearTrash() {
  const trash=(await allPhotos()).filter(p=>p.deleted);
  if(!trash.length)return notify("Trash is already empty.");
  if(!confirm(`Permanently delete ${trash.length} item(s)?`))return;
  for(const p of trash)await removePhoto(p.id);
  notify("Trash cleared.");render();
}
async function exportData() {
  const photos=(await allPhotos()).map(({id,name,type,createdAt,favorite,album,deleted})=>({id,name,type,createdAt,favorite,album,deleted}));
  const blob=new Blob([JSON.stringify(photos,null,2)],{type:"application/json"});
  const url=makeURL(blob),a=document.createElement("a");
  a.href=url;a.download="gallery-index.json";a.click();URL.revokeObjectURL(url);
  notify("Gallery index exported. Original media files are not included.");
}

$("addPhotoBtn").onclick=$("emptyAddBtn").onclick=()=>$("fileInput").click();
$("fileInput").onchange=e=>{importFiles(e.target.files);e.target.value="";};
$("createAlbumBtn").onclick=createAlbum;
$("viewerClose").onclick=closeViewer;
$("favoriteBtn").onclick=toggleFavorite;
$("deleteBtn").onclick=deleteOrRestore;
$("shareBtn").onclick=sharePhoto;
$("editBtn").onclick=openEditor;
$("editorClose").onclick=()=>{$("editor").hidden=true;if(editorURL)URL.revokeObjectURL(editorURL);editorURL=null;};
$("saveEditBtn").onclick=saveEditedCopy;
$("rotateBtn").onclick=()=>{rotation=(rotation+90)%360;applyEditor();};
["brightness","contrast","saturation"].forEach(id=>$(id).oninput=applyEditor);
document.querySelectorAll("[data-preset]").forEach(btn=>btn.onclick=()=>{
  const p=btn.dataset.preset;
  $("brightness").value=p==="vivid"?115:100;
  $("contrast").value=p==="vivid"?120:100;
  $("saturation").value=p==="vivid"?155:100;
  $("editPreview").style.filter=p==="grayscale"?"grayscale(1)":p==="sepia"?"sepia(1)":`brightness(${$("brightness").value}%) contrast(${$("contrast").value}%) saturate($("saturation").value}%)`;
  if(p==="grayscale"||p==="sepia"){ $("brightness").value=100;$("contrast").value=100;$("saturation").value=100; }
  applyEditor();
});
$("searchToggle").onclick=()=>{$("searchWrap").hidden=!$("searchWrap").hidden;if(!$("searchWrap").hidden)$("searchInput").focus();};
$("searchClose").onclick=()=>{$("searchWrap").hidden=true;$("searchInput").value="";render();};
$("searchInput").oninput=render;
$("sortBtn").onclick=()=>{sortNewest=!sortNewest;$("sortBtn").innerHTML=sortNewest?'Newest <i class="bi bi-chevron-down"></i>':'Name <i class="bi bi-chevron-down"></i>';render();};
$("filterRow").querySelectorAll("button").forEach(btn=>btn.onclick=()=>{
  currentFilter=btn.dataset.filter;
  $("filterRow").querySelectorAll("button").forEach(b=>b.classList.toggle("active",b===btn));
  render();
});
document.querySelectorAll(".nav-item").forEach(btn=>btn.onclick=()=>{
  currentPage=btn.dataset.page;currentFilter="all";updateNav();render();
});
$("settingsBtn").onclick=()=>$("settingsPanel").hidden=false;
$("settingsClose").onclick=()=>$("settingsPanel").hidden=true;
$("clearTrashBtn").onclick=clearTrash;
$("exportBtn").onclick=exportData;
$("viewerMore").onclick=()=>notify("Use the actions below to manage this photo.");

window.addEventListener("beforeinstallprompt",e=>{
  e.preventDefault();deferredInstall=e;$("installBtn").hidden=false;
});
$("installBtn").onclick=async()=>{
  if(!deferredInstall)return;
  deferredInstall.prompt();await deferredInstall.userChoice;
  deferredInstall=null;$("installBtn").hidden=true;
};
window.addEventListener("appinstalled",()=>notify("App installed successfully!"));

async function init() {
  try {
    db=await openDB();
    await render();
    if("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./service-worker.js").catch(err=>console.warn("SW:",err));
    }
  } catch(e) {
    console.error(e);notify("Storage could not be initialized. Please use a supported browser.");
  }
}
init();
