(function () {
  'use strict';

// 文案表由 webview.js 注入（跟随 VSCode 界面语言）；缺失时退化为空对象，页面不至于炸。
const S = (typeof window !== 'undefined' && window.__I18N) || {};

/** 把 {0} {1} 占位符替换成实际值。 */
function f(template, ...args) {
  return String(template == null ? '' : template).replace(/\{(\d+)\}/g, (m, i) => (args[i] != null ? args[i] : m));
}
  const vscode = acquireVsCodeApi();
  const icon = window.runnerIcon;
  const saved = vscode.getState() || {};
  let state = null;
  let listOpen = !!saved.listOpen;
  let pendingAction = '';
  let pendingConfiguration = null;
  let earlyRuntime = null;
  const $ = (id) => document.getElementById(id);
  const pendingLabels = { run: S.pendingRun, install: S.pendingInstall, restart: S.pendingRestart, build: S.pendingBuild, cleanBuild: S.pendingCleanBuild, startAvd: S.pendingStartAvd };

  ['envDetails', 'manageDetails'].forEach((id) => {
    $(id).open = !!saved[id];
    $(id).addEventListener('toggle', persist);
  });

  function persist() {
    vscode.setState({ listOpen, envDetails: $('envDetails').open, manageDetails: $('manageDetails').open });
  }

  window.addEventListener('message', (event) => {
    const msg = event.data;
    if (!msg) return;
    if (msg.type === 'state') {
      state = Object.assign({}, msg.state, earlyRuntime || {});
      earlyRuntime = null;
      render();
    } else if (msg.type === 'runtime') {
      if (state) { state = Object.assign({}, state, msg.runtime); render(); }
      else earlyRuntime = msg.runtime;
    } else if (msg.type === 'actionComplete' && msg.action === pendingAction) {
      pendingAction = '';
      pendingConfiguration = null;
      render();
    }
  });

  document.addEventListener('change', (event) => {
    const field = event.target.id === 'moduleSelect' ? 'module'
      : event.target.id === 'variantSelect' ? 'buildVariant'
      : event.target.id === 'flavorInput' ? 'flavor'
      : null;
    if (!field || pendingAction || hostBusy()) return;
    const value = field === 'flavor' ? String(event.target.value || '').trim() : event.target.value;
    if (field === 'flavor' && value === ((state.configuration || {}).flavor || '')) return;
    pendingConfiguration = { field, value };
    pendingAction = 'setConfiguration';
    render();
    vscode.postMessage({ type: 'setConfiguration', ...pendingConfiguration });
  });

  function hostBusy() { return !!state && (!!state.building || !!state.avdStartup || !!(state.operation && state.operation.status === 'running')); }

  document.addEventListener('click', (event) => {
    const el = event.target.closest('[data-action]');
    if (!el || el.disabled) return;
    const action = el.getAttribute('data-action');
    if (action === 'toggleList') {
      listOpen = !listOpen;
      persist();
      render();
      $('deviceToggle').focus();
      return;
    }
    if ((pendingAction || hostBusy()) && !['cancel', 'showOutput', 'settings', 'toggleList', 'mirror'].includes(action)) return;
    const message = { type: action };
    if (action === 'selectDevice') {
      message.serial = el.getAttribute('data-serial');
      listOpen = false;
      persist();
    }
    if (action === 'startAvd') message.name = el.getAttribute('data-name');
    if (!['cancel', 'showOutput', 'settings'].includes(action)) pendingAction = action;
    render();
    if (action === 'selectDevice' && $('deviceToggle')) $('deviceToggle').focus();
    vscode.postMessage(message);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && event.target.id === 'flavorInput') {
      event.target.blur();
      return;
    }
    if (event.key === 'Escape' && listOpen) {
      listOpen = false;
      persist();
      render();
      const toggle = $('deviceToggle');
      if (toggle) toggle.focus();
    }
  });

  function esc(value) {
    return String(value === undefined || value === null ? '' : value).replace(/[&<>"']/g, (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function deviceList(devices, avds, standalone) {
    const ready = devices.filter((d) => d.state === 'device');
    const bad = devices.filter((d) => d.state !== 'device');
    let html = '';
    if (ready.length) {
      const ordered = ready.slice().sort((a, b) => Number(a.isEmulator) - Number(b.isEmulator));
      let group = '';
      for (const d of ordered) {
        const label = d.isEmulator ? S.runningEmulator : S.physical;
        if (label !== group) { html += '<div class="list-label">' + label + '</div>'; group = label; }
        const active = state.current && d.serial === state.current.serial;
        html += '<button class="device-row' + (active ? ' active' : '') + '" data-action="selectDevice" data-serial="' + esc(d.serial) + '" aria-pressed="' + !!active + '"' + (pendingAction || hostBusy() ? ' disabled' : '') + '>' +
          icon(d.isEmulator ? 'monitor' : 'phone') + '<span class="row-main"><strong>' + esc(d.model || d.serial) + '</strong><small>' + esc(d.serial) + '</small></span>' + (active ? icon('check') : '') + '</button>';
      }
    }
    if (bad.length) {
      html += '<div class="list-label">' + S.needsAttention + '</div>';
      for (const d of bad) {
        const hint = d.state === 'unauthorized' ? S.allowUsbDebug : d.state === 'offline' ? S.deviceOffline : d.state;
        html += '<div class="device-row">' + icon('warning') + '<span class="row-main"><strong>' + esc(d.model || d.serial) + '</strong><small>' + esc(hint) + '</small></span></div>';
      }
    }
    if (avds.length) {
      html += '<div class="list-label">' + S.availableAvds + '</div>';
      for (const name of avds) {
        html += '<button class="device-row" data-action="startAvd" data-name="' + esc(name) + '"' + (pendingAction || hostBusy() ? ' disabled' : '') + '>' + icon('monitor') +
          '<span class="row-main" title="' + esc(name) + '"><strong>' + esc(name) + '</strong></span><span class="row-tag">' + S.start + '</span>' + icon('play') + '</button>';
      }
    }
    return html ? '<div id="deviceList" class="device-list' + (standalone ? ' standalone' : '') + '">' + html + '</div>' : '';
  }

  function deviceHtml() {
    if (!state.isProject) {
      return '<div class="device-card empty-card">' + icon('folder') + '<strong class="empty-title">' + S.openProject + '</strong><span class="empty-hint">' + S.openProjectHint + '</span></div>';
    }
    const cur = state.current;
    const devices = state.devices || [];
    const avds = state.avds || [];
    if (!cur) {
      const title = state.error ? S.cannotConnectAdb : state.preferredDisconnected ? S.targetDisconnected : S.connectDevice;
      const hint = state.error ? S.checkSdkHint : state.preferredDisconnected ? esc((state.preferredDevice || {}).model) + S.reconnectHint : S.connectHint;
      return '<div class="device-card empty-card">' + icon(state.error ? 'warning' : 'phone') + '<strong class="empty-title">' + title + '</strong><span class="empty-hint">' + hint + '</span><button class="text-btn" data-action="refresh"' + (pendingAction ? ' disabled' : '') + '>' + icon('refresh') + S.redetect + '</button></div>' + deviceList(devices, avds, true);
    }
    const running = cur.appRunning;
    const appLabel = !state.packageName ? S.packageUnknown : running ? S.appRunning : S.appNotRunning;
    return '<button id="deviceToggle" class="device-card" data-action="toggleList" aria-label="' + S.selectTargetDevice + esc(cur.model || cur.serial) + '" aria-expanded="' + listOpen + '"' + (listOpen ? ' aria-controls="deviceList"' : '') + '>' +
      '<span class="device-head"><span class="device-glyph">' + icon(cur.isEmulator ? 'monitor' : 'phone') + '</span><span class="device-text"><strong class="device-name" title="' + esc(cur.model || cur.serial) + '">' + esc(cur.model || cur.serial) + '</strong><span class="device-sub">' +
      (cur.isEmulator ? S.emulator : S.physical) + (cur.android ? '<span class="separator">/</span>Android ' + esc(cur.android) : '') + '</span></span>' + icon('chevron', 'device-chevron') + '</span>' +
      '<span class="device-bottom"><span class="device-serial" title="' + esc(cur.serial) + '">' + esc(cur.serial) + '</span><span class="app-state' + (running ? ' on' : '') + '"><span class="dot' + (running ? '' : ' off') + '"></span>' + appLabel + '</span></span></button>' +
      (listOpen ? deviceList(devices, avds, false) : '');
  }

  function duration(start, end) {
    if (end && end - start < 1000) return S.lessThanSecond;
    const seconds = Math.max(0, Math.floor(((end || Date.now()) - start) / 1000));
    return seconds >= 60 ? Math.floor(seconds / 60) + S.minutes + seconds % 60 + S.seconds : seconds + S.seconds;
  }

  function elapsed(start, end, className) {
    return '<span class="' + (className || '') + '" data-start="' + Number(start) + '" data-end="' + Number(end || 0) + '">' + duration(start, end) + '</span>';
  }

  function updateElapsed() {
    document.querySelectorAll('[data-start]').forEach((el) => {
      const text = duration(Number(el.dataset.start), Number(el.dataset.end));
      if (el.textContent !== text) el.textContent = text;
    });
  }

  function statusHtml() {
    if (state.avdStartup) {
      const startup = state.avdStartup;
      return { kind: 'building', html: icon('monitor') + '<div class="status-copy"><strong>' + (startup.phase === 'booting' ? S.waitingBoot : S.pendingStartAvd) + '</strong><span>' + esc(startup.name) + '</span></div>' + elapsed(startup.startedAt, 0, 'operation-time') + '<div class="bar" role="progressbar" aria-label="' + S.waitingEmulatorReady + '"></div>' };
    }
    if (pendingAction === 'setConfiguration') {
      return { kind: 'building', html: icon('settings') + '<div class="status-copy"><strong>' + S.switchingConfig + '</strong><span>' + S.syncingConfig + '</span></div>' };
    }
    const operation = state.operation;
    const config = state.configuration || {};
    if (operation && operation.configKey === config.key) {
      const running = operation.status === 'running';
      const failed = operation.steps.find((step) => step.status === 'failed' || step.status === 'cancelled');
      const active = operation.steps.find((step) => step.status === 'running');
      const successTitles = { run: S.doneRun, build: S.doneBuild, cleanBuild: S.doneCleanBuild, install: S.doneInstall, launch: S.doneLaunch, restart: S.doneRestart };
      const title = running ? active ? S.inProgress + active.label + '…' : S.preparing : operation.status === 'success' ? successTitles[operation.kind] || S.taskDone : operation.status === 'cancelled' ? f(S.cancelledWith, failed ? failed.label : S.task) : f(S.failedWith, failed ? failed.label : S.task);
      const steps = operation.steps.map((step) => '<div class="operation-step ' + esc(step.status) + '">' + icon(step.status === 'success' ? 'check' : step.status === 'failed' ? 'warning' : step.status === 'cancelled' ? 'close' : step.status === 'running' ? 'clock' : 'info') + esc(step.label) + '<small>' + (step.startedAt ? elapsed(step.startedAt, step.endedAt) : S.waiting) + '</small></div>').join('');
      const detail = operation.detail || (failed && failed.detail) || operation.note || (active && active.key === 'build' ? state.buildTask : operation.deviceLabel) || (running ? S.awaitingDeviceOrTask : S.gradleBuild);
      const outputLink = operation.status === 'failed' || operation.status === 'cancelled' ? '<button class="text-btn" data-action="showOutput">' + S.viewOutput + ' ' + icon('chevron') + '</button>' : '';
      return { kind: 'status-operation ' + (running ? 'building' : operation.status === 'success' ? 'ok' : operation.status === 'cancelled' ? 'idle' : 'err'), html: '<div class="operation-steps" aria-label="' + S.runStages + '">' + steps + '</div>' + icon(running ? 'clock' : operation.status === 'success' ? 'check' : 'warning') + '<div class="status-copy"><strong>' + esc(title) + '</strong><span>' + esc(detail) + '</span>' + outputLink + '</div>' + elapsed(operation.startedAt, operation.endedAt, 'operation-time') + (running ? '<div class="bar" role="progressbar" aria-label="' + S.taskInProgress + '"></div>' : '') };
    }
    if (state.error) return { kind: 'err', html: icon('warning') + '<div class="status-copy"><strong>' + S.deviceError + '</strong><span>' + esc(state.error) + '</span></div>' };
    if (state.building || pendingLabels[pendingAction]) {
      return { kind: 'building', html: icon('clock') + '<div class="status-copy"><strong>' + (state.building ? S.pendingBuild : pendingLabels[pendingAction]) + '</strong><span>' + esc(state.buildTask || '') + '</span></div><div class="bar" role="progressbar" aria-label="' + S.taskInProgress + '"></div>' };
    }
    if (state.lastBuild && state.lastBuild.configKey === config.key) {
      return { kind: state.lastBuild.ok ? 'ok' : 'err', html: icon(state.lastBuild.ok ? 'check' : 'warning') + '<div class="status-copy"><strong>' + (state.lastBuild.ok ? S.lastBuildOk : state.lastBuild.cancelled ? S.lastBuildCancelled : S.lastBuildFailed) + '</strong><span>' + esc(state.lastBuild.task) + '</span></div>' };
    }
    return { kind: 'idle', html: icon('clock') + '<div class="status-copy"><strong>' + S.waitingRun + '</strong><span>' + (state.isProject ? S.pickConfigHint : S.openProjectFirstHint) + '</span></div>' };
  }

  function flavorNote(config) {
    const flavors = config.flavors || [];
    if (config.flavorMultiDimension) {
      return S.multiDimFlavor;
    }
    if (config.flavorAuto) {
      return f(S.multiFlavorDefault, esc(config.resolvedFlavor));
    }
    if (config.flavorUnknown) {
      return S.noFlavor;
    }
    const chosen = (config.flavor || '').toLowerCase();
    if (config.flavorSource === 'configured' && flavors.length && !flavors.some((name) => name.toLowerCase() === chosen)) {
      return f(S.flavorNotFound, esc(config.flavor));
    }
    return '';
  }

  function configurationHtml() {
    const config = state.configuration || { module: 'app', variant: 'debug', modules: ['app'], variants: ['debug', 'release'] };
    [['moduleSelect', config.modules, config.module, 'module'], ['variantSelect', config.variants, config.variant, 'buildVariant']].forEach(([id, options, selected, field]) => {
      const html = options.map((value) => '<option value="' + esc(value) + '">' + esc(field === 'buildVariant' ? value.charAt(0).toUpperCase() + value.slice(1) : value) + '</option>').join('');
      updateHtml(id, html);
      $(id).value = pendingConfiguration && pendingConfiguration.field === field ? pendingConfiguration.value : selected;
      $(id).disabled = !state.isProject || hostBusy() || !!pendingAction || config.locked;
    });
    // 渠道：datalist 下拉 + 自由输入，留空表示自动
    const flavorInput = $('flavorInput');
    if (document.activeElement !== flavorInput) {
      const pending = pendingConfiguration && pendingConfiguration.field === 'flavor';
      flavorInput.value = pending ? pendingConfiguration.value : (config.flavor || '');
    }
    flavorInput.placeholder = config.resolvedFlavor || S.auto;
    flavorInput.disabled = !state.isProject || hostBusy() || !!pendingAction || config.locked;
    updateHtml('flavorOptions', (config.flavors || []).map((name) => '<option value="' + esc(name) + '"></option>').join(''));
    const note = flavorNote(config);
    $('flavorNote').hidden = !note;
    updateHtml('flavorNote', note);
    $('packageLabel').textContent = state.packageName || S.packageUnknown;
    $('packageLabel').title = state.packageName || S.specifyAppId;
    $('taskLabel').textContent = (state.env || {}).task || '';
    $('taskLabel').title = (state.env || {}).task || '';
    $('configNote').hidden = !config.locked;
    updateHtml('configNote', config.locked ? f(S.configLocked, esc((config.overrides || []).join(' / '))) : '');
  }

  function apkHtml() {
    const apk = state.apk;
    if (!apk) return '<div class="apk-heading">' + icon('download') + '<span class="apk-name">' + S.noApk + '</span></div><div class="apk-meta">' + S.apkAfterBuild + '</div>';
    const operation = state.operation;
    const installed = operation && operation.kind === 'install' && operation.status === 'success' && state.current && operation.deviceSerial === state.current.serial && operation.configKey === (state.configuration || {}).key && !!state.packageName;
    return '<div class="apk-heading">' + icon('download') + '<span class="apk-name" title="' + esc(apk.path) + '">' + esc(apk.name) + '</span><span class="meta">' + (apk.size / 1024 / 1024).toFixed(1) + ' MB</span></div><div class="apk-meta" title="' + S.fileModified + '">' + esc(new Date(apk.modifiedAt).toLocaleString([], { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })) + ' ' + S.builtAt + '</div>' + (installed ? '<button class="text-btn apk-launch" data-action="launch">' + icon('play') + S.launchApp + '</button>' : '');
  }

  function envHtml() {
    const env = state.env || {};
    const rows = [
      ['SDK', env.sdk, S.notDetected], ['JDK', env.jdk, S.notDetected],
      ['Gradle', env.gradle, S.notRecognized], [S.task, env.task, S.notRecognized],
      [S.packageName, state.packageName, S.notRecognized], ['APK', env.apk, S.notBuilt]
    ];
    return rows.map(([key, value, fallback]) => {
      const display = key === 'APK' && value ? value.split(/[\\/]/).pop() : value;
      return '<div class="env-row"><span class="env-key">' + key + '</span><span class="env-val' + (value ? '' : ' missing') + '" title="' + esc(value || fallback) + '">' + esc(display || fallback) + '</span></div>';
    }).join('');
  }

  function updateHtml(id, html) {
    if ($(id).innerHTML !== html) $(id).innerHTML = html;
  }

  function render() {
    if (!state) return;
    // Keep keyboard focus in the device picker when a polling update changes its markup.
    const focus = document.activeElement;
    const focusedAction = focus && $('deviceArea').contains(focus) && focus.getAttribute('data-action');
    const focusedKey = focusedAction && (focus.getAttribute('data-serial') || focus.getAttribute('data-name') || '');
    updateHtml('deviceArea', deviceHtml());
    if (focusedAction) {
      const replacement = Array.from($('deviceArea').querySelectorAll('[data-action]')).find((el) =>
        el.getAttribute('data-action') === focusedAction && (el.getAttribute('data-serial') || el.getAttribute('data-name') || '') === focusedKey);
      if (replacement && !replacement.disabled) replacement.focus();
    }
    $('deviceArea').setAttribute('aria-busy', 'false');
    configurationHtml();
    updateHtml('envBody', envHtml());
    updateHtml('apkSection', apkHtml());
    const status = statusHtml();
    $('statusBox').className = 'status ' + status.kind;
    updateHtml('statusBox', status.html);
    const hasDevice = !!state.current;
    const busy = hostBusy() || !!pendingAction;
    const project = !!state.isProject;
    const hasPackage = !!state.packageName;
    const disabled = {
      runBtn: !project || !hasDevice || busy,
      buildBtn: !project || busy,
      cleanBtn: !project || busy,
      installBtn: !project || !hasDevice || !state.apk || busy,
      stopBtn: !hasDevice || !hasPackage || busy,
      restartBtn: !hasDevice || !hasPackage || busy,
      logcatBtn: !hasDevice || busy,
      mirrorBtn: !hasDevice,
      doctorBtn: busy,
      uninstallBtn: !hasDevice || !hasPackage || busy,
      clearDataBtn: !hasDevice || !hasPackage || busy,
      refreshBtn: busy
    };
    Object.keys(disabled).forEach((id) => { $(id).disabled = disabled[id]; });
    $('installBtn').title = state.apk ? S.hintInstall : S.installNoApk;
    $('refreshBtn').classList.toggle('spinning', pendingAction === 'refresh');
    $('cancelBtn').hidden = !state.building;
    const activeStep = state.operation && state.operation.status === 'running' && state.operation.steps.find((step) => step.status === 'running');
    $('runLabel').textContent = activeStep ? S.inProgress + activeStep.label + '…' : state.building ? S.pendingBuild : pendingAction === 'run' ? S.pendingRun : S.run;
    $('runHint').innerHTML = !project ? S.openProjectFirst : !hasDevice ? S.connectToRun : S.buildHint;
    const count = (state.devices || []).filter((d) => d.state === 'device').length;
    $('deviceCount').textContent = count ? f(S.connectedCount, count) : project ? S.notConnected : S.notDetectedStatus;
    const env = state.env || {};
    const found = [env.sdk, env.jdk, env.gradle].filter(Boolean).length;
    $('envSummary').textContent = found === 3 ? S.detected : f(S.detectedCount, found);
    $('versionLabel').textContent = state.version ? 'v' + state.version : 'Android tools';
  }

  setInterval(updateElapsed, 1000);
  vscode.postMessage({ type: 'ready' });
})();
