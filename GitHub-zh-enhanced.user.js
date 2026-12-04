// ==UserScript==
// @name         GitHub Chinese Enhanced
// @version      1.2.0
// @description  Translate GitHub interface text into Simplified Chinese.
// @match        https://github.com/*
// @match        https://gist.github.com/*
// @grant        GM_xmlhttpRequest
// @inject-into  content
// @run-at       document-idle
// ==/UserScript==

(() => {
  'use strict';

  const LANG = 'zh-CN';
  // GitHub navigation terms missing from the upstream locale dictionary.
  const BUILTIN_DICT = {
    'home':'首页','feed':'动态','all issues':'所有议题','dashboard':'控制面板','repositories':'仓库','your repositories':'你的仓库','your projects':'你的项目','your teams':'你的团队','explore':'探索','marketplace':'市场','sponsors':'赞助者','notifications':'通知',
    'issues':'议题','pull requests':'拉取请求','pull request':'拉取请求','code':'代码','actions':'操作','projects':'项目','wiki':'维基','security':'安全','insights':'洞察','settings':'设置','discussions':'讨论',
    'create new':'新建','new issue':'新建议题','new pull request':'新建拉取请求','open':'开启','closed':'已关闭','merged':'已合并','draft':'草稿','close issue':'关闭议题','reopen issue':'重新开启议题','edit':'编辑','delete':'删除','save':'保存','cancel':'取消','submit':'提交','update':'更新',
    'search':'搜索','search or jump to…':'搜索或跳转到…','filter':'筛选','sort':'排序','clear':'清除','apply':'应用','view all':'查看全部','show more':'显示更多','show less':'收起','load more':'加载更多','copy':'复制','copied':'已复制','copy link':'复制链接','permalink':'永久链接','share':'分享','download':'下载','upload files':'上传文件','add file':'添加文件','create new file':'创建新文件','go to file':'跳转到文件',
    'commits':'提交记录','commit':'提交','branches':'分支','tags':'标签','releases':'发行版本','contributors':'贡献者','watch':'关注','unwatch':'取消关注','star':'星标','unstar':'取消星标','fork':'复刻','pin':'置顶','unpin':'取消置顶','labels':'标签','milestones':'里程碑','assignees':'负责人','assign yourself':'指派给自己',
    'add a comment':'添加评论','leave a comment':'发表评论','write':'编写','preview':'预览','comment':'评论','comments':'评论','review':'审查','approve':'批准','request changes':'请求修改','changes requested':'需要修改','checks':'检查','files changed':'已更改文件','conversation':'对话','activity':'活动','timeline':'时间线','participants':'参与者','author':'作者','assignee':'负责人','maintainer':'维护者','member':'成员','members':'成员','organization':'组织','organizations':'组织','people':'人员','teams':'团队',
    'repository':'仓库','public':'公开','private':'私有','internal':'内部','visibility':'可见性','general':'常规','access':'访问权限','collaborators':'协作者','webhooks':'网络钩子','integrations':'集成','applications':'应用','billing':'账单','password':'密码','email':'电子邮件','profile':'个人资料','account':'账户','appearance':'外观','accessibility':'无障碍','language':'语言','theme':'主题','light':'浅色','dark':'深色','system':'跟随系统','enabled':'已启用','disabled':'已禁用','enable':'启用','disable':'禁用',
    'more':'更多','less':'更少','today':'今天','yesterday':'昨天','just now':'刚刚','verified':'已验证','unverified':'未验证','required':'必填','optional':'可选','loading':'正在加载','retry':'重试','success':'成功','failed':'失败','error':'错误','warning':'警告','no results':'没有结果','no description':'暂无描述','nothing to show':'暂无内容','you have no notifications':'你没有通知',
    'sign in':'登录','sign out':'退出登录','sign up':'注册','new':'新建','back':'返回','next':'下一步','previous':'上一步','continue':'继续','done':'完成','close':'关闭','open in new tab':'在新标签页中打开','copy to clipboard':'复制到剪贴板','manage cookies':'管理 Cookie','terms':'条款','privacy':'隐私','status':'服务状态','docs':'文档','contact':'联系','help':'帮助','support':'支持','community':'社区'
  };
  const SKIP_TAGS = new Set([
    'SCRIPT', 'STYLE', 'NOSCRIPT', 'CODE', 'PRE', 'TEXTAREA', 'SVG',
    'PATH', 'IMG', 'IFRAME', 'CANVAS', 'KBD', 'SAMP'
  ]);
  const SKIP_SELECTOR = [
    '#readme',
    '#file-name-editor-breadcrumb',
    '#StickyHeader',
    '#sticky-file-name-id',
    '#sticky-breadcrumb',
    '.markdown-body',
    '.blob-code',
    '.CodeMirror',
    '.cm-editor',
    '.react-code-lines',
    '.js-navigation-container',
    '.PRIVATE_TreeView-item',
    '.react-tree-show-tree-items',
    '.js-path-segment',
    '.final-path',
    '.topic-tag',
    '.repo',
    '.repo-list',
    '.search-match',
    '.search-input-container',
    '[data-testid="readme"]',
    '[contenteditable="true"]'
  ].join(',');

  let locale = { css: [], dict: {} };
  let observer;
  let scheduled = false;
  const pendingRoots = new Set();
  const translatedCache = new Map();

  function normalize(value) {
    return String(value ?? '')
      .replace(/\u00a0/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLocaleLowerCase('en-US');
  }

  function loadLocale(onComplete) {
    let completed = false;
    const finish = () => {
      if (completed) return;
      completed = true;
      locale.dict = { ...locale.dict, ...BUILTIN_DICT };
      onComplete();
    };

    try {
      GM_xmlhttpRequest({
        method: 'GET',
        url: 'https://raw.githubusercontent.com/k1995/github-i18n-plugin/master/locales/zh-CN.json',
        timeout: 20000,
        onload(response) {
          try {
            if (response.status >= 200 && response.status < 300) {
              const parsed = JSON.parse(response.responseText);
              if (parsed && parsed.dict && typeof parsed.dict === 'object') {
                locale = parsed;
              }
            } else {
              console.warn('[GitHub 中文增强版] 中文词库请求失败，HTTP 状态：', response.status);
            }
          } catch (error) {
            console.warn('[GitHub 中文增强版] 中文词库解析失败，将仅运行基础功能。', error);
          }
          finish();
        },
        onerror(error) {
          console.warn('[GitHub 中文增强版] 中文词库网络请求失败，将仅运行基础功能。', error);
          finish();
        },
        ontimeout() {
          console.warn('[GitHub 中文增强版] 中文词库请求超时，将仅运行基础功能。');
          finish();
        }
      });
    } catch (error) {
      console.warn('[GitHub 中文增强版] 无法启动中文词库请求，将仅运行基础功能。', error);
      finish();
    }
  }

  function isSkipped(node) {
    const el = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
    if (!el) return true;
    if (el.isContentEditable) return true;
    if (SKIP_TAGS.has(el.tagName)) return true;
    return Boolean(el.closest?.(SKIP_SELECTOR));
  }

  function translateTextNode(node) {
    if (!node || node.nodeType !== Node.TEXT_NODE || isSkipped(node)) return;
    const original = node.nodeValue;
    if (!original || !original.trim()) return;

    const key = normalize(original);
    const translated = locale.dict[key];
    if (typeof translated !== 'string' || !translated || translated === original) return;

    // 保留原始空白，避免破坏按钮、菜单和标签的排版。
    const leading = original.match(/^\s*/)?.[0] ?? '';
    const trailing = original.match(/\s*$/)?.[0] ?? '';
    const nextValue = leading + translated + trailing;
    if (node.nodeValue !== nextValue) node.nodeValue = nextValue;
  }

  const TRANSLATABLE_ATTRIBUTES = [
    'aria-label',
    'title',
    'placeholder',
    'data-confirm',
    'data-disable-with'
  ];

  function translateAttributes(el) {
    if (!(el instanceof Element) || isSkipped(el)) return;

    for (const attr of TRANSLATABLE_ATTRIBUTES) {
      const original = el.getAttribute(attr);
      if (!original) continue;
      const translated = locale.dict[normalize(original)];
      if (typeof translated === 'string' && translated && translated !== original) {
        el.setAttribute(attr, translated);
      }
    }

    if (el instanceof HTMLInputElement || el instanceof HTMLButtonElement) {
      if (['button', 'submit', 'reset'].includes(el.type) || el instanceof HTMLButtonElement) {
        const original = el.value;
        const translated = locale.dict[normalize(original)];
        if (original && typeof translated === 'string' && translated !== original) {
          el.value = translated;
        }
      }
    }
  }

  function translateRoot(root) {
    if (!root) return;
    if (root.nodeType === Node.TEXT_NODE) {
      translateTextNode(root);
      return;
    }
    if (root.nodeType !== Node.ELEMENT_NODE && root !== document) return;

    const start = root === document ? document.body : root;
    if (!start || isSkipped(start)) return;

    if (start instanceof Element) translateAttributes(start);

    const walker = document.createTreeWalker(
      start,
      NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
      {
        acceptNode(node) {
          if (node.nodeType === Node.ELEMENT_NODE) {
            if (isSkipped(node)) return NodeFilter.FILTER_REJECT;
            return NodeFilter.FILTER_SKIP;
          }
          return isSkipped(node) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
        }
      }
    );

    let node;
    while ((node = walker.nextNode())) {
      if (node.nodeType === Node.TEXT_NODE) {
        translateTextNode(node);
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        translateAttributes(node);
      }
    }
  }

  function applyCssTranslations() {
    if (!Array.isArray(locale.css)) return;
    for (const rule of locale.css) {
      if (!rule || typeof rule.selector !== 'string' || typeof rule.key !== 'string') continue;
      // 不执行词库提供的 HTML 注入规则，避免远程词库内容被当作 HTML 执行。
      if (rule.key === '!html') continue;
      try {
        document.querySelectorAll(rule.selector).forEach((el) => {
          if (rule.key === 'textContent') {
            const replacement = String(rule.replacement ?? '');
            if (el.textContent !== replacement) el.textContent = replacement;
          } else if (['placeholder', 'aria-label', 'title', 'value'].includes(rule.key)) {
            el.setAttribute(rule.key, String(rule.replacement ?? ''));
          }
        });
      } catch (error) {
        console.debug('[GitHub 中文增强版] 跳过无效 CSS 词库规则：', rule.selector, error);
      }
    }
  }
    function formatRelativeTime(el) {
    const datetime = el.getAttribute('datetime');
    if (!datetime) return;
    const timestamp = Date.parse(datetime);
    if (!Number.isFinite(timestamp)) return;

    const seconds = Math.round((timestamp - Date.now()) / 1000);
    const units = [
      ['year', 31536000],
      ['month', 2592000],
      ['week', 604800],
      ['day', 86400],
      ['hour', 3600],
      ['minute', 60],
      ['second', 1]
    ];
    const formatter = new Intl.RelativeTimeFormat('zh-CN', { numeric: 'auto' });
    const [unit, size] = units.find(([, size]) => Math.abs(seconds) >= size) || units[units.length - 1];
    const output = formatter.format(Math.round(seconds / size), unit);

    if (el.shadowRoot) {
      if (el.shadowRoot.textContent !== output) el.shadowRoot.textContent = output;
    } else if (el.textContent !== output) {
      el.textContent = output;
    }
  }

  function localizeTimes(root = document) {
    if (root instanceof Element && root.matches('relative-time')) formatRelativeTime(root);
    root.querySelectorAll?.('relative-time').forEach(formatRelativeTime);
  }

  function queueRoot(root) {
    if (!root) return;
    pendingRoots.add(root);
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      const roots = [...pendingRoots];
      pendingRoots.clear();

      const elements = roots.filter((n) => n.nodeType === Node.ELEMENT_NODE);
      const reduced = elements.filter((el) => !elements.some((other) => other !== el && other.contains(el)));
      roots.filter((n) => n.nodeType === Node.TEXT_NODE).forEach(translateTextNode);
      reduced.forEach((el) => {
        translateRoot(el);
        localizeTimes(el);
      });
    });
  }

  function installObserver() {
    if (observer) observer.disconnect();
    observer = new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === 'childList') {
          record.addedNodes.forEach(queueRoot);
        } else if (record.type === 'attributes') {
          queueRoot(record.target);
        }
      }
    });

    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['placeholder', 'aria-label', 'title', 'data-confirm', 'data-disable-with']
    });
  }

  function translateRepositoryDescription() {
    if (!/^\/[^/]+\/[^/]+\/?$/.test(location.pathname)) return;
    const description = document.querySelector('.repository-content .f4');
    if (!description || description.querySelector('[data-ghzh-translate]')) return;

    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = '翻译项目简介';
    button.dataset.ghzhTranslate = 'true';
    button.style.cssText = 'margin-top:6px;padding:2px 7px;border:1px solid var(--borderColor-default);border-radius:6px;background:transparent;color:var(--fgColor-accent);font-size:12px;cursor:pointer;';
    description.append(document.createElement('br'), button);

    button.addEventListener('click', () => {
      const text = [...description.childNodes]
        .filter((n) => n !== button && !(n.nodeType === Node.ELEMENT_NODE && n.tagName === 'BR'))
        .map((n) => n.textContent || '')
        .join(' ')
        .trim();
      if (!text) return;

      button.disabled = true;
      button.textContent = '正在请求翻译…';
      const repoId = document.querySelector('meta[name="octolytics-dimension-repository_id"]')?.content || '';
      GM_xmlhttpRequest({
        method: 'GET',
        url: 'https://www.github-zh.com/translate?i=' + encodeURIComponent(repoId) + '&q=' + encodeURIComponent(text),
        onload(response) {
          if (response.status >= 200 && response.status < 300) {
            const result = document.createElement('span');
            result.textContent = response.responseText;
            result.style.cssText = 'display:block;margin-top:6px;font-size:13px;';
            description.append(result);
            button.textContent = '已翻译';
          } else {
            button.disabled = false;
            button.textContent = '翻译项目简介（重试）';
          }
        },
        onerror() {
          button.disabled = false;
          button.textContent = '翻译项目简介（重试）';
        }
      });
    });
  }

  function runFullPass() {
    applyCssTranslations();
    translateRoot(document);
    localizeTimes(document);
    translateRepositoryDescription();
  }

  function start() {
    loadLocale(() => {
      runFullPass();
      installObserver();
    });

    let lastUrl = location.href;
    const checkUrl = () => {
      if (location.href === lastUrl) return;
      lastUrl = location.href;
      queueRoot(document.body);
      setTimeout(() => {
        applyCssTranslations();
        translateRepositoryDescription();
        localizeTimes(document);
      }, 100);
    };
    window.addEventListener('popstate', checkUrl);
    window.addEventListener('turbo:load', checkUrl);
    window.addEventListener('pjax:end', checkUrl);
    setInterval(checkUrl, 800);
  }

  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start, { once: true });
})();
[exit status 0]
