// Smart Trash Bin Monitor - Frontend only
// Simulates ultrasonic sensor readings (0-100%) and updates UI with a circular gauge.
// Stores history in localStorage and supports CSV export. No backend required.

(function() {
	'use strict';

	// DOM references
	const gaugeProgress = document.getElementById('gaugeProgress');
	const percentText = document.getElementById('percentText');
	const bar = document.getElementById('bar');
	const statusText = document.getElementById('statusText');
	const statusIcon = document.getElementById('statusIcon');
	const lastUpdatedEl = document.getElementById('lastUpdated');
	const historyBody = document.getElementById('historyBody');
	const toggleSimBtn = document.getElementById('toggleSimBtn');
	const manualUpdateBtn = document.getElementById('manualUpdateBtn');
	const clearHistoryBtn = document.getElementById('clearHistoryBtn');
	const exportCsvBtn = document.getElementById('exportCsvBtn');
	const alertBanner = document.getElementById('alertBanner');
	const alertText = document.getElementById('alertText');
	const googleSignInBtn = document.getElementById('googleSignInBtn');
	const userMenu = document.getElementById('userMenu');
	const userAvatar = document.getElementById('userAvatar');
	const userName = document.getElementById('userName');
	const signOutBtn = document.getElementById('signOutBtn');

	// Gauge constants
	const RADIUS = 100;
	const CIRCUMFERENCE = 2 * Math.PI * RADIUS; // ~628.319
	if (gaugeProgress) {
		gaugeProgress.style.strokeDasharray = String(CIRCUMFERENCE);
		gaugeProgress.style.strokeDashoffset = String(CIRCUMFERENCE);
	}

	// Simulation state
	let simulationIntervalId = null;
	let isRunning = false;
	let lastValue = 0;

	// LocalStorage keys
	const STORAGE_KEY = 'smartTrashBinHistory';
	const AUTH_KEY = 'smartTrashBinAuthUser';
	const GOOGLE_CLIENT_ID = 'REPLACE_WITH_YOUR_CLIENT_ID.apps.googleusercontent.com';

	// Utility: get now as human-readable string
	function formatTime(date) {
		return date.toLocaleString([], {
			year: 'numeric', month: 'short', day: '2-digit',
			hour: '2-digit', minute: '2-digit', second: '2-digit'
		});
	}

	// Auth helpers
	function base64UrlDecode(str) {
		str = str.replace(/-/g, '+').replace(/_/g, '/');
		const pad = str.length % 4;
		if (pad) str += '='.repeat(4 - pad);
		return atob(str);
	}
	function decodeJwt(token) {
		try {
			const payload = token.split('.')[1];
			return JSON.parse(base64UrlDecode(payload));
		} catch (e) { return null; }
	}
	function showSignedIn(profile) {
		if (!profile) return;
		if (userAvatar) userAvatar.src = profile.picture || '';
		if (userName) userName.textContent = profile.name || profile.email || 'User';
		if (googleSignInBtn) googleSignInBtn.classList.add('hidden');
		if (userMenu) userMenu.classList.remove('hidden');
	}
	function showSignedOut() {
		if (userAvatar) userAvatar.src = '';
		if (userName) userName.textContent = '';
		if (googleSignInBtn) googleSignInBtn.classList.remove('hidden');
		if (userMenu) userMenu.classList.add('hidden');
	}
	function onGoogleCredential(response) {
		const token = response && response.credential;
		if (!token) return;
		const payload = decodeJwt(token);
		if (!payload) return;
		const profile = {
			name: payload.name,
			email: payload.email,
			picture: payload.picture,
			sub: payload.sub,
			exp: payload.exp,
			idToken: token
		};
		localStorage.setItem(AUTH_KEY, JSON.stringify(profile));
		showSignedIn(profile);
	}
	function initGoogleSignIn() {
		if (!window.google || !google.accounts || !google.accounts.id) {
			// Retry until script loads
			setTimeout(initGoogleSignIn, 300);
			return;
		}
		if (!GOOGLE_CLIENT_ID || GOOGLE_CLIENT_ID.startsWith('REPLACE_WITH_')) {
			// Client ID not configured; hide button
			if (googleSignInBtn) googleSignInBtn.title = 'Configure Google Client ID to enable Sign-In';
			return;
		}
		google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: onGoogleCredential, auto_select: false });
		if (googleSignInBtn) {
			google.accounts.id.renderButton(googleSignInBtn, { theme: 'filled_black', size: 'medium', shape: 'pill', text: 'signin_with' });
		}
		google.accounts.id.prompt();
	}
	function signOut() {
		localStorage.removeItem(AUTH_KEY);
		try { if (window.google && google.accounts && google.accounts.id) google.accounts.id.disableAutoSelect(); } catch (e) {}
		showSignedOut();
	}
	function restoreAuthFromStorage() {
		try {
			const raw = localStorage.getItem(AUTH_KEY);
			if (!raw) { showSignedOut(); return; }
			const profile = JSON.parse(raw);
			showSignedIn(profile);
		} catch (e) { showSignedOut(); }
	}

	// Utility: persist and load history
	function loadHistory() {
		try {
			const raw = localStorage.getItem(STORAGE_KEY);
			if (!raw) return [];
			const parsed = JSON.parse(raw);
			return Array.isArray(parsed) ? parsed : [];
		} catch (e) {
			console.error('Failed to load history', e);
			return [];
		}
	}
	function saveHistory(history) {
		try {
			localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
		} catch (e) {
			console.error('Failed to save history', e);
		}
	}

	// Determine status bucket and UI styles
	function getStatusInfo(percent) {
		if (percent >= 100) {
			return { label: 'Full', cls: 'state-high', icon: 'fa-regular fa-face-frown', color: 'high' };
		}
		if (percent >= 80) {
			return { label: 'Almost Full', cls: 'state-high', icon: 'fa-regular fa-face-meh', color: 'high' };
		}
		if (percent >= 40) {
			return { label: 'Half Full', cls: 'state-medium', icon: 'fa-regular fa-face-smile', color: 'medium' };
		}
		return { label: 'Empty', cls: 'state-low', icon: 'fa-regular fa-face-smile', color: 'low' };
	}

	// Update UI from percentage value (0..100)
	function updateUI(percent, timestamp = new Date()) {
		const clamped = Math.max(0, Math.min(100, Math.round(percent)));

		// Update gauge
		const offset = CIRCUMFERENCE - (clamped / 100) * CIRCUMFERENCE;
		if (gaugeProgress) gaugeProgress.style.strokeDashoffset = String(offset);
		if (percentText) percentText.textContent = `${clamped}%`;
		if (bar) bar.style.width = `${clamped}%`;

		// Status & icon
		const info = getStatusInfo(clamped);
		statusText.textContent = info.label;
		statusIcon.className = info.icon;

		// State color classes on body for CSS targeting
		document.body.classList.remove('state-low', 'state-medium', 'state-high');
		document.body.classList.add(info.cls);

		// Update time
		if (lastUpdatedEl) lastUpdatedEl.textContent = formatTime(timestamp);

		// Alerts
		if (clamped >= 80 && clamped < 100) {
			showAlert('Bin is nearly full (≥ 80%).');
		} else if (clamped >= 100) {
			showAlert('Bin is FULL (≥ 100%).');
		} else {
			hideAlert();
		}
	}

	function showAlert(message) {
		alertText.textContent = message;
		alertBanner.hidden = false;
	}
	function hideAlert() {
		alertBanner.hidden = true;
	}

	// Append to history table and persist
	function appendHistory(percent, timestamp) {
		const info = getStatusInfo(percent);
		const row = document.createElement('tr');
		const timeCell = document.createElement('td');
		const valueCell = document.createElement('td');
		const statusCell = document.createElement('td');
		timeCell.textContent = formatTime(timestamp);
		valueCell.textContent = `${Math.round(percent)}%`;
		statusCell.textContent = info.label;
		row.appendChild(timeCell);
		row.appendChild(valueCell);
		row.appendChild(statusCell);
		historyBody.prepend(row);

		// Persist newest-first array
		const history = loadHistory();
		history.unshift({ time: timestamp.toISOString(), value: Math.round(percent), status: info.label });
		// keep last 200
		if (history.length > 200) history.length = 200;
		saveHistory(history);
	}

	function renderHistoryFromStorage() {
		historyBody.innerHTML = '';
		const stored = loadHistory();
		stored.forEach(entry => {
			const row = document.createElement('tr');
			const timeCell = document.createElement('td');
			const valueCell = document.createElement('td');
			const statusCell = document.createElement('td');
			timeCell.textContent = formatTime(new Date(entry.time));
			valueCell.textContent = `${entry.value}%`;
			statusCell.textContent = entry.status;
			row.appendChild(timeCell);
			row.appendChild(valueCell);
			row.appendChild(statusCell);
			historyBody.appendChild(row);
		});
	}

	// Simulate a sensor reading (0..100%)
	function simulateReading(prev) {
		// Bias towards gradual changes with occasional jumps
		const noise = (Math.random() - 0.5) * 12; // -6..+6
		let next = prev + noise;
		// 10% chance of jump event
		if (Math.random() < 0.1) {
			next += (Math.random() - 0.5) * 40; // big change
		}
		// Clamp
		next = Math.max(0, Math.min(100, next));
		return next;
	}

	function takeReadingAndUpdate() {
		lastValue = simulateReading(lastValue);
		const now = new Date();
		updateUI(lastValue, now);
		appendHistory(lastValue, now);
	}

	function startSimulation() {
		if (isRunning) return;
		isRunning = true;
		toggleSimBtn.innerHTML = '<i class="fa-solid fa-pause"></i> Pause Simulation';
		// Vary interval slightly to avoid robotic cadence
		const base = 3000;
		const jitter = () => base + Math.floor(Math.random() * 1500);
		takeReadingAndUpdate();
		simulationIntervalId = setInterval(takeReadingAndUpdate, jitter());
		// Periodically reset interval to new jittered value
		setTimeout(function cycle() {
			if (!isRunning) return;
			clearInterval(simulationIntervalId);
			simulationIntervalId = setInterval(takeReadingAndUpdate, jitter());
			setTimeout(cycle, 20000);
		}, 20000);
	}

	function pauseSimulation() {
		if (!isRunning) return;
		isRunning = false;
		toggleSimBtn.innerHTML = '<i class="fa-solid fa-play"></i> Start Simulation';
		clearInterval(simulationIntervalId);
	}

	function toggleSimulation() {
		if (isRunning) pauseSimulation(); else startSimulation();
	}

	function manualUpdate() {
		// Independent random value for manual action
		lastValue = Math.floor(Math.random() * 101);
		const now = new Date();
		updateUI(lastValue, now);
		appendHistory(lastValue, now);
	}

	function clearHistory() {
		saveHistory([]);
		renderHistoryFromStorage();
	}

	function exportCsv() {
		const rows = loadHistory();
		const headers = ['time_iso', 'time_local', 'fill_percent', 'status'];
		const lines = [headers.join(',')];
		rows.forEach(r => {
			const tLocal = formatTime(new Date(r.time));
			lines.push([r.time, '"' + tLocal + '"', r.value, '"' + r.status + '"'].join(','));
		});
		const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = 'smart_trash_bin_history.csv';
		document.body.appendChild(a);
		a.click();
		document.body.removeChild(a);
		URL.revokeObjectURL(url);
	}

	// Wire events
	if (toggleSimBtn) toggleSimBtn.addEventListener('click', toggleSimulation);
	if (manualUpdateBtn) manualUpdateBtn.addEventListener('click', manualUpdate);
	if (clearHistoryBtn) clearHistoryBtn.addEventListener('click', clearHistory);
	if (exportCsvBtn) exportCsvBtn.addEventListener('click', exportCsv);
	if (signOutBtn) signOutBtn.addEventListener('click', signOut);

	// Init: render stored history and set initial UI
	renderHistoryFromStorage();
	const history = loadHistory();
	if (history.length > 0) {
		const latest = history[0];
		lastValue = latest.value;
		updateUI(latest.value, new Date(latest.time));
	} else {
		updateUI(0, new Date());
	}
	restoreAuthFromStorage();
	initGoogleSignIn();

	// Optional: auto-start simulation after a short delay for demo convenience
	setTimeout(() => startSimulation(), 600);
})();