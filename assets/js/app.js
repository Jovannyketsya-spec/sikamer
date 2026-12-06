const $ = id => document.getElementById(id);

document.addEventListener('DOMContentLoaded', () => {
  const toggle = document.querySelector('.mobile-toggle'), nav = document.querySelector('.nav');
  if (toggle && nav) toggle.addEventListener('click', () => nav.classList.toggle('open'));

  const passToggle = $('togglePassword');
  if (passToggle) passToggle.addEventListener('click', () => {
    const p = $('password');
    p.type = p.type === 'password' ? 'text' : 'password';
  });

  // 1. LOGIN FIREBASE AUTH
  const login = $('loginForm');
  if (login) login.addEventListener('submit', async e => {
    e.preventDefault();
    if (window.firebaseReady) await window.firebaseReady;
    const err = $('loginError'); err.hidden = true;
    let user = $('username').value.trim().toLowerCase();
    if (user === 'admin') user = 'admin@sikamer.local';
    if (user === 'masyarakat' || user === 'user') user = 'masyarakat@sikamer.local';
    try {
      const cred = await auth.signInWithEmailAndPassword(user, $('password').value);
      const role = cred.user.email === 'admin@sikamer.local' ? 'admin' : 'masyarakat';
      sessionStorage.setItem('sikamer_role', role);
      sessionStorage.setItem('sikamer_user', cred.user.email);
      location.href = role === 'admin' ? 'admin.html' : 'peta.html';
    } catch (error) {
      err.hidden = false;
      err.textContent = 'Login gagal. Periksa email dan kata sandi.';
    }
  });

  // 2. LOGOUT & PROTEKSI ADMIN
  const logout = $('logoutBtn');
  if (logout) logout.addEventListener('click', async e => {
    e.preventDefault();
    if (window.firebaseReady) await window.firebaseReady;
    if (auth) await auth.signOut().catch(() => {});
    sessionStorage.clear();
    location.href = 'index.html';
  });

  if ($('adminGreeting')) {
    if (sessionStorage.getItem('sikamer_role') !== 'admin') return location.replace('login.html');
    $('adminGreeting').textContent = '♙  ' + (sessionStorage.getItem('sikamer_user') || 'Admin');
  }

  // 3. CRUD ADMIN FIRESTORE
  const rows = $('rows');
  if (rows) {
    const notice = $('tableNotice'), fmt = n => Number(n || 0).toLocaleString('id-ID', { maximumFractionDigits: 2 });
    let areas = [];

    const updateStats = () => {
      const s = document.querySelectorAll('.dash-stats .stat-card strong span');
      if (s.length >= 3) {
        s[0].textContent = areas.length;
        s[1].textContent = areas.filter(a => String(a.status).toLowerCase() === 'kampung').length;
        s[2].textContent = areas.filter(a => String(a.status).toLowerCase() === 'kelurahan').length;
      }
    };

    const render = () => {
      const q = ($('tableSearch').value || '').toLocaleLowerCase('id');
      rows.innerHTML = '';
      areas.filter(a => [a.name, a.district, a.status].join(' ').toLocaleLowerCase('id').includes(q)).forEach(a => {
        const tr = document.createElement('tr');
        [a.name, a.district, a.status, fmt(a.size), fmt(a.population)].forEach(v => {
          const td = document.createElement('td'); td.textContent = v; tr.appendChild(td);
        });
        const td = document.createElement('td');
        const edit = document.createElement('button'); edit.className = 'edit'; edit.textContent = '✎'; edit.onclick = () => openForm(a);
        const del = document.createElement('button'); del.className = 'delete'; del.textContent = '▤';
        del.onclick = async () => {
          if (!confirm('Hapus ' + a.name + '?')) return;
          await db.collection('wilayah').doc(String(a.id)).delete();
          areas = areas.filter(x => x.id !== a.id); updateStats(); render();
        };
        td.append(edit, del); tr.appendChild(td); rows.appendChild(tr);
      });
    };

    const loadData = async () => {
      if (window.firebaseReady) await window.firebaseReady;
      if (!db) return;
      const snap = await db.collection('wilayah').get();
      areas = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => String(a.name).localeCompare(String(b.name), 'id'));
      if (notice) notice.textContent = 'Terhubung ke Cloud Firestore (' + areas.length + ' wilayah).';
      updateStats(); render();
    };

    const modal = $('modal');
    const openForm = a => {
      $('modalTitle').textContent = a ? 'Edit Wilayah' : 'Tambah Wilayah';
      $('areaId').value = a?.id ?? ''; $('areaName').value = a?.name ?? ''; $('areaDistrict').value = a?.district ?? '';
      $('areaStatus').value = a?.status ?? 'Kampung'; $('areaSize').value = a?.size ?? ''; $('areaPopulation').value = a?.population ?? '';
      modal.classList.add('show');
    };

    $('addBtn').onclick = () => openForm(null);
    $('cancelBtn').onclick = () => modal.classList.remove('show');
    $('areaForm').onsubmit = async e => {
      e.preventDefault();
      const id = $('areaId').value;
      const item = { name: $('areaName').value.trim(), district: $('areaDistrict').value.trim(), status: $('areaStatus').value, size: Number($('areaSize').value), population: Number($('areaPopulation').value) };
      if (id) {
        await db.collection('wilayah').doc(id).update(item);
        areas = areas.map(a => a.id === id ? { id, ...item } : a);
      } else {
        const ref = await db.collection('wilayah').add(item);
        areas.push({ id: ref.id, ...item });
      }
      updateStats(); render(); modal.classList.remove('show');
    };
    $('tableSearch').addEventListener('input', render);
    loadData();
  }

  // 4. PETA INTERAKTIF SINKRON FIRESTORE + GOOGLE MAPS ROUTE
  const frame = $('mainMap'), search = $('placeSearch'), filter = $('districtFilter'), message = $('mapMessage');
  if (frame) {
    let ready = false, selectedCoords = null;
    const getLayer = () => { try { return frame.contentWindow.layer_PetaMeraukeFinal_1; } catch (e) { return null; } };

    const showFeature = (p, l) => {
      $('detailName').textContent = p.Kampung || p.NAMOBJ || '—';
      $('detailDistrict').textContent = p.Distrik || '—';
      $('detailStatus').textContent = p.Status || '—';
      $('detailArea').textContent = Number(p.Luas_Km2 || 0).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' km²';
      $('detailPopulation').textContent = Number(p.Penduduk || p.Jumlah_Pen || 0).toLocaleString('id-ID') + ' jiwa';
      selectedCoords = (l && typeof l.getBounds === 'function') ? l.getBounds().getCenter() : null;
    };

    const run = () => {
      const layer = getLayer(); if (!ready || !layer) return;
      const term = (search?.value || '').trim().toLocaleLowerCase('id'), district = filter?.value || '', hits = [];
      layer.eachLayer(l => {
        const p = l.feature?.properties || {};
        const ok = [p.Kampung, p.NAMOBJ, p.Distrik, p.Status].join(' ').toLocaleLowerCase('id').includes(term) && (!district || String(p.Distrik || '') === district);
        layer.resetStyle(l);
        if (ok) hits.push(l); else l.setStyle({ opacity: 0, fillOpacity: 0 });
      });
      if (hits.length) {
        frame.contentWindow.map.fitBounds(frame.contentWindow.L.featureGroup(hits).getBounds(), { maxZoom: 13 });
        if (hits.length === 1) { hits[0].openPopup(); showFeature(hits[0].feature.properties, hits[0]); }
      }
      if (message) message.textContent = hits.length ? `Ditemukan ${hits.length} wilayah.` : 'Wilayah tidak ditemukan.';
    };

    const initFrame = async () => {
      try { if (frame.contentDocument?.body.classList.contains('map-page')) return; } catch (e) {}
      if (window.firebaseReady) await window.firebaseReady;
      const layer = getLayer(); if (!layer) return;
      ready = true;

      if (db) {
        const snap = await db.collection('wilayah').get().catch(() => null);
        if (snap && !snap.empty) {
          const mapDb = new Map();
          snap.forEach(d => { const v = d.data(); if (v.name) mapDb.set(v.name.trim().toLowerCase(), v); });
          layer.eachLayer(l => {
            const p = l.feature?.properties, u = p && mapDb.get((p.Kampung || p.NAMOBJ || '').trim().toLowerCase());
            if (u) {
              p.Kampung = u.name; p.Distrik = u.district; p.Status = u.status; p.Luas_Km2 = u.size; p.Penduduk = u.population; p.Jumlah_Pen = u.population;
              if (typeof l.setPopupContent === 'function') {
                l.setPopupContent(
                  '<table><tr><th scope="row">Kampung</th><td>' + u.name + '</td></tr>' +
                  '<tr><th scope="row">Kabupaten</th><td>Merauke</td></tr>' +
                  '<tr><th scope="row">Provinsi</th><td>Papua Selatan</td></tr>' +
                  '<tr><th scope="row">Distrik</th><td>' + u.district + '</td></tr>' +
                  '<tr><th scope="row">Luas_Km2</th><td>' + u.size + '</td></tr>' +
                  '<tr><th scope="row">Status</th><td>' + u.status + '</td></tr>' +
                  '<tr><th scope="row">Jumlah_Pen</th><td>' + u.population + '</td></tr></table>'
                );
              }
            }
          });
        }
      }

      if (filter) {
        filter.innerHTML = '<option value="">Filter Distrik</option>';
        const names = new Set();
        layer.eachLayer(l => { if (l.feature?.properties?.Distrik) names.add(String(l.feature.properties.Distrik)); });
        [...names].sort((a, b) => a.localeCompare(b, 'id')).forEach(n => {
          const op = document.createElement('option'); op.value = n; op.textContent = n; filter.appendChild(op);
        });
      }

      try {
        frame.contentDocument.addEventListener('click', () => setTimeout(() => {
          frame.contentWindow.map?.eachLayer(l => { if (l.feature && l.isPopupOpen?.()) showFeature(l.feature.properties, l); });
        }, 80));
      } catch (e) {}
    };

    frame.addEventListener('load', initFrame);
    if (getLayer()) initFrame();
    if (search) search.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); run(); } });
    if (filter) filter.addEventListener('change', run);
const routeBtn = $('showRoute');
if (routeBtn) routeBtn.addEventListener('click', () => {
const place = ($('detailName')?.textContent || '').trim(), dist = ($('detailDistrict')?.textContent || '').trim();
if (!place || place === 'Pilih wilayah pada peta' || place === '—') {
if (message) message.textContent = 'Pilih wilayah terlebih dahulu.'; return;
}
const dest = selectedCoords ? (selectedCoords.lat + ',' + selectedCoords.lng) : encodeURIComponent(place + ', Distrik ' + dist + ', Merauke');
window.open('https://www.' + 'google.com' + '/maps/dir/' + '?api=1&destination=' + dest, '_blank', 'noopener');
});
}
});
  const chartPanel = document.querySelector('.chart-panel');
  if (chartPanel) {
    (async () => {
      if (window.firebaseReady) await window.firebaseReady;
      if (!db) return;
      const snap = await db.collection('wilayah').get().catch(() => null);
      if (!snap || snap.empty) return;
      const list = snap.docs.map(d => d.data());
      const total = list.length;
      const kampung = list.filter(a => String(a.status).toLowerCase() === 'kampung').length;
      const kelurahan = list.filter(a => String(a.status).toLowerCase() === 'kelurahan').length;
      const spans = document.querySelectorAll('.stats-page .stat-card strong span');
      if (spans.length >= 3) { spans[0].textContent = total; spans[1].textContent = kampung; spans[2].textContent = kelurahan; }
      const bars = chartPanel.querySelectorAll('.bar-row');
      if (bars.length >= 2 && total > 0) {
        bars[0].querySelector('i').style.width = ((kampung / total) * 100).toFixed(2) + '%';
        bars[0].querySelector('b').textContent = kampung;
        bars[1].querySelector('i').style.width = ((kelurahan / total) * 100).toFixed(2) + '%';
        bars[1].querySelector('b').textContent = kelurahan;
      }
    })();
  }
