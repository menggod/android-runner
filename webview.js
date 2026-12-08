'use strict';

const vscode = require('vscode');
const icon = require('./media/icons');
const i18n = require('./i18n');

function getNonce() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let text = '';
  for (let i = 0; i < 32; i++) {
    text += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return text;
}

/**
 * 左侧活动栏的图形化面板。
 * 只负责渲染与消息转发，业务逻辑全部由 extension.js 通过 api 注入。
 */
class RunnerViewProvider {
  constructor(extensionUri, api) {
    this.extensionUri = extensionUri;
    this.api = api;
    this.view = null;
  }

  resolveWebviewView(webviewView) {
    this.view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, 'media')]
    };
    webviewView.webview.html = this.render(webviewView.webview);

    webviewView.webview.onDidReceiveMessage(async (msg) => {
      if (!msg || !msg.type) {
        return;
      }
      try {
        await this.api.onAction(msg.type, msg);
      } catch (e) {
        if (this.api.onError) {
          this.api.onError(e);
        }
      } finally {
        webviewView.webview.postMessage({ type: 'actionComplete', action: msg.type });
      }
    });

    webviewView.onDidDispose(() => {
      this.view = null;
    });

    this.refresh();
  }

  /** 主动拉一次最新状态（首次打开面板时用）。 */
  refresh() {
    Promise.resolve()
      .then(() => this.api.getState())
      .then((s) => this.push(s))
      .catch(() => {});
  }

  push(state) {
    if (this.view && state) {
      this.view.webview.postMessage({ type: 'state', state });
    }
  }

  postRuntime(runtime) {
    if (this.view) this.view.webview.postMessage({ type: 'runtime', runtime });
  }

  render(webview) {
    const nonce = getNonce();
    const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(this.extensionUri, 'media', 'view.css'));
    const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(this.extensionUri, 'media', 'view.js'));
    const iconsUri = webview.asWebviewUri(vscode.Uri.joinPath(this.extensionUri, 'media', 'icons.js'));
    const csp = [
      "default-src 'none'",
      `style-src ${webview.cspSource}`,
      `script-src 'nonce-${nonce}' ${webview.cspSource}`,
      `img-src ${webview.cspSource} data:`
    ].join('; ');

    // 文案表整张注入，前端 view.js 直接用 window.__I18N，不重复维护两份。
    const S = i18n.strings();
    const lang = i18n.currentLang() === 'zh' ? 'zh-CN' : 'en';

    return `<!DOCTYPE html>
<html lang="${lang}">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="${csp}">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link rel="stylesheet" href="${styleUri}">
  <title>Android Device Runner</title>
</head>
<body>
  <main class="runner" aria-label="${S.consoleLabel}">
    <header class="topbar">
      <div class="brand-mark">${icon('brand')}</div>
      <div class="brand-text"><h1>Android Device Runner</h1><span>by menggod</span></div>
      <button class="icon-btn" id="refreshBtn" data-action="refresh" title="${S.hintRefresh}" aria-label="${S.hintRefresh}">${icon('refresh')}</button>
    </header>

    <section class="device-section" aria-labelledby="deviceHeading">
      <div class="section-heading"><h2 id="deviceHeading">${S.targetDevice}</h2><span id="deviceCount" class="meta">${S.detecting}</span></div>
      <div id="deviceArea" aria-busy="true"><div class="device-card loading-card"><span class="skeleton skeleton-icon"></span><span class="skeleton-lines"><span class="skeleton"></span><span class="skeleton short"></span></span></div></div>
    </section>

    <section class="build-config" aria-label="${S.buildConfig}">
      <div class="config-fields">
        <label>${S.module}<select id="moduleSelect" aria-label="${S.hintBuildModule}" disabled><option>app</option></select></label>
        <label>${S.variant}<select id="variantSelect" aria-label="${S.hintBuildVariant}" disabled><option>Debug</option></select></label>
      </div>
      <label class="config-flavor">${S.flavor}<input id="flavorInput" list="flavorOptions" placeholder="${S.auto}" autocomplete="off" spellcheck="false" aria-label="${S.hintBuildFlavor}" disabled><datalist id="flavorOptions"></datalist></label>
      <div id="flavorNote" class="config-note" hidden></div>
      <div id="packageLabel" class="config-package" title="${S.currentPackage}">${S.awaitingPackage}</div>
      <div id="taskLabel" class="config-task"></div>
      <div id="configNote" class="config-note" hidden></div>
    </section>

    <section class="run-section" aria-label="${S.run}">
      <button class="action primary" id="runBtn" data-action="run" disabled>${icon('play')}<span id="runLabel">${S.run}</span></button>
      <div class="run-hint" id="runHint">${S.buildHint}</div>
    </section>

    <section id="statusBox" class="status idle" aria-live="polite" aria-atomic="true">${icon('clock')}<div class="status-copy"><strong>${S.awaitingFirstBuild}</strong><span>${S.buildResultHint}</span></div></section>
    <button class="action cancel" id="cancelBtn" data-action="cancel" hidden>${icon('close')}<span>${S.cancelBuild}</span></button>

    <section class="actions-section" aria-labelledby="actionsHeading">
      <div class="section-heading"><h2 id="actionsHeading">${S.commonActions}</h2><button class="text-btn" data-action="showOutput" title="${S.hintOpenOutput}">${S.buildOutput} ${icon('log')}</button></div>
      <div class="action-grid">
        <button class="action secondary" id="buildBtn" data-action="build" title="${S.hintBuildOnly}" disabled>${icon('build')}<span>${S.build}</span></button>
        <button class="action secondary" id="cleanBtn" data-action="cleanBuild" title="${S.hintCleanRebuild}" disabled>${icon('clear')}<span>${S.cleanRebuild}</span></button>
        <button class="action secondary" id="installBtn" data-action="install" title="${S.hintInstall}" disabled>${icon('download')}<span>${S.installApk}</span></button>
        <button class="action secondary" id="restartBtn" data-action="restart" title="${S.hintRestart}" disabled>${icon('refresh')}<span>${S.restartApp}</span></button>
        <button class="action secondary" id="logcatBtn" data-action="logcat" title="${S.hintLogcat}" disabled>${icon('log')}<span>${S.deviceLogs}</span></button>
        <button class="action secondary" id="mirrorBtn" data-action="mirror" title="${S.hintMirror}" disabled>${icon('monitor')}<span>${S.mirror}</span></button>
        <button class="action secondary" id="stopBtn" data-action="stop" title="${S.hintStop}" disabled>${icon('stop')}<span>${S.stopApp}</span></button>
        <button class="action secondary" id="doctorBtn" data-action="doctor" title="${S.hintDoctor}">${icon('doctor')}<span>${S.doctor}</span></button>
      </div>
    </section>

    <section id="apkSection" class="apk-section" aria-label="${S.apkInfo}"></section>

    <details class="disclosure" id="envDetails">
      <summary>${icon('settings')}<span>${S.buildEnv}</span><span id="envSummary" class="meta"></span>${icon('chevron', 'disclosure-chevron')}</summary>
      <div id="envBody" class="env-body"></div>
      <button class="text-btn env-settings" data-action="settings">${S.openSettings} ${icon('chevron')}</button>
    </details>

    <details class="disclosure management" id="manageDetails">
      <summary>${icon('phone')}<span>${S.appManagement}</span>${icon('chevron', 'disclosure-chevron')}</summary>
      <p class="management-hint">${S.destructiveHint}</p>
      <div class="action-grid management-grid">
        <button class="action danger" id="clearDataBtn" data-action="clearData" disabled>${icon('clear')}<span>${S.clearData}</span></button>
        <button class="action danger" id="uninstallBtn" data-action="uninstall" disabled>${icon('trash')}<span>${S.uninstallApp}</span></button>
      </div>
    </details>

    <footer class="footer"><span class="wordmark">menggod</span><span id="versionLabel" class="meta">Android tools</span></footer>
  </main>
  <script nonce="${nonce}">window.__I18N = ${JSON.stringify(S).replace(/</g, '\\u003c')};</script>
  <script nonce="${nonce}" src="${iconsUri}"></script>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
  }
}

module.exports = { RunnerViewProvider };
