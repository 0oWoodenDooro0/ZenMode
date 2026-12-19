(function () {
  function start() {
    if (window.ZenEngine) {
      window.ZenEngine.init('youtube');
    } else {
      console.error("ZenMode not found!");
    }

    GridFixer.init();
  }

  const GridFixer = {
    updateTimeout: null,

    init() {
      const target = document.querySelector('ytd-app') || document.body || document.documentElement;

      const observer = new MutationObserver((mutations) => {
        let shouldUpdate = false;
        for (const m of mutations) {
          if (m.addedNodes.length > 0) {
            shouldUpdate = true;
            break;
          }
        }
        if (shouldUpdate) this.scheduleUpdate();
      });

      if (target) {
        observer.observe(target, { childList: true, subtree: true });
      }

      window.addEventListener('resize', () => this.scheduleUpdate());

      const attrObserver = new MutationObserver((mutations) => {
        for (const m of mutations) {
          const attr = m.attributeName ? m.attributeName.toLowerCase() : '';
          if (
            attr.startsWith('data-zm-yt_home_videosperrow') ||
            attr === 'data-zm-yt_home_hideads' ||
            attr === 'data-zm-yt_home_hideshorts'
          ) {
            this.scheduleUpdate();
            break;
          }
        }
      });
      attrObserver.observe(document.documentElement, { attributes: true });

      setTimeout(() => this.update(), 500);
      setTimeout(() => this.update(), 1500);
    },

    scheduleUpdate() {
      if (this.updateTimeout) clearTimeout(this.updateTimeout);
      this.updateTimeout = setTimeout(() => this.update(), 50);
    },

    getItemsPerRow(grid) {
      if (!grid) return 5;

      const style = getComputedStyle(grid);
      const val = style.getPropertyValue('--ytd-rich-grid-items-per-row').trim();
      const parsed = parseInt(val, 10);

      return Number.isFinite(parsed) && parsed > 0 ? parsed : 5;
    },

    update() {
      const grid = document.querySelector('ytd-rich-grid-renderer');
      if (!grid) return;

      const n = this.getItemsPerRow(grid);

      const contents = grid.querySelector('#contents');
      const directChildren = contents ? Array.from(contents.children) : [];
      const hasDirectRichItems = directChildren.some(child => child.tagName === 'YTD-RICH-ITEM-RENDERER');

      if (hasDirectRichItems) {
        // Batch style reads before DOM mutations to avoid interleaved style recalculations
        const visibility = directChildren.map(child => getComputedStyle(child).display !== 'none');
        let col = 0;
        directChildren.forEach((child, i) => {
          if (!visibility[i]) {
            if (child.tagName === 'YTD-RICH-ITEM-RENDERER') {
              child.removeAttribute('is-in-first-column');
            }
            return;
          }
          if (child.tagName === 'YTD-RICH-ITEM-RENDERER') {
            if (col % n === 0) {
              child.setAttribute('is-in-first-column', '');
            } else {
              child.removeAttribute('is-in-first-column');
            }
            col++;
          } else if (child.tagName === 'YTD-RICH-SECTION-RENDERER') {
            col = 0;
          }
        });
        return;
      }

      const allItems = Array.from(grid.querySelectorAll('ytd-rich-item-renderer'));
      const nonSectionItems = allItems.filter(item => !item.closest('ytd-rich-section-renderer'));
      const visibility = nonSectionItems.map(item => getComputedStyle(item).display !== 'none');
      let col = 0;
      nonSectionItems.forEach((item, i) => {
        if (!visibility[i]) {
          item.removeAttribute('is-in-first-column');
          return;
        }
        if (col % n === 0) {
          item.setAttribute('is-in-first-column', '');
        } else {
          item.removeAttribute('is-in-first-column');
        }
        col++;
      });
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }

})();
