const siteConfig = [
  {
    regex: /youtube\.com$/,
    siteKey: "youtube",
    prefix: "yt",
    categories: [
      {
        name: "Home",
        options: [
          { id: "hideTabs", label: "Hide Tabs", default: false },
          { id: "hideAllVideos", label: "Hide All Video", default: false },
          { id: "hideShorts", label: "Hide Shorts", default: false },
          { id: "hideAds", label: "Hide Ads", default: false },
          { id: "hideWatchedProgress", label: "Hide Watch Progress", default: false },
          { id: "hideFeedShelves", label: "Hide Feed Shelves", default: false },
          { id: "hideMixes", label: "Hide Mixes", default: false },
          { id: "hideLiveVideos", label: "Hide Live Videos", default: false },
          { id: "hideVideoBadges", label: "Hide Video Badges", default: false },
          { id: "hideThumbnailPreview", label: "Hide Hover Preview", default: false },
          { id: "hideFeedNudge", label: "Hide Feed Nudge", default: false },
          { id: "videosPerRowAuto", label: "Video Per Row Auto", type: "checkbox", default: false },
          { id: "videosPerRow", label: "Video Per Row", type: "range", min: 3, max: 8, default: 3 },
        ]
      },
      {
        name: "Header",
        options: [
          { id: "hideSidebar", label: "Hide Sidebar", default: false },
          { id: "hideYoutubeLogo", label: "Hide Youtube Logo", default: false },
          { id: "hideCountryCode", label: "Hide Country Code", default: false },
          { id: "hideLogoDoodle", label: "Hide Logo Doodle", default: false },
          { id: "hideSearchBar", label: "Hide Search Bar", default: false },
          { id: "hideSearchSuggestions", label: "Hide Search Suggestions", default: false },
          { id: "hideMircophoneSearchIcon", label: "Hide Mircophone Search Icon", default: false },
          { id: "hideCreateIcon", label: "Hide Create Icon", default: false },
          { id: "hideNotificationsIcon", label: "Hide Notifications Icon", default: false },
          { id: "hideNotificationsBadge", label: "Hide Notifications Badge", default: false },
          { id: "hideAccountIcon", label: "Hide Account Icon", default: false },
          { id: "hideSignInButton", label: "Hide Sign In Button", default: false }
        ]
      },
      {
        name: "Sidebar",
        options: [
          { id: "hideHomePanel", label: "Hide Home Panel", default: false },
          { id: "hideHomeButton", label: "Hide Home Button", default: false },
          { id: "hideShortsButton", label: "Hide Shorts Button", default: false },
          { id: "hideSubscriptionsButton", label: "Hide Subscriptions Button", default: false },
          { id: "hideSubscriptionsPanel", label: "Hide Subscriptions Panel", default: false },
          { id: "hideAllSubscriptionsButton", label: "Hide All Subscriptions Button", default: false },
          { id: "hideSubscriptionsBadges", label: "Hide Subscriptions Badges", default: false },
          { id: "hideYouPanel", label: "Hide You Panel", default: false },
          { id: "hideYouButton", label: "Hide You Button", default: false },
          { id: "hideYourChannelButton", label: "Hide Your Channel Button", default: false },
          { id: "hideHistoryButton", label: "Hide History Button", default: false },
          { id: "hidePlaylistsButton", label: "Hide Playlists Button", default: false },
          { id: "hideWatchLaterButton", label: "Hide Watch Later Button", default: false },
          { id: "hideLikedVideosButton", label: "Hide Liked Videos Button", default: false },
          { id: "hideYourVideosButton", label: "Hide Your Videos Button", default: false },
          { id: "hideDownloadsButton", label: "Hide Downloads Button", default: false },
          { id: "hideClipsButton", label: "Hide Clips Button", default: false },
          { id: "hideCoursesButton", label: "Hide Courses Button", default: false },
          { id: "hideExplorePanel", label: "Hide Explore Panel", default: false },
          { id: "hideMusicButton", label: "Hide Music Button", default: false },
          { id: "hideMoviesButton", label: "Hide Movies Button", default: false },
          { id: "hideLiveButton", label: "Hide Live Button", default: false },
          { id: "hideGamingButton", label: "Hide Gaming Button", default: false },
          { id: "hidePodcastsButton", label: "Hide Podcasts Button", default: false },
          { id: "hidePlayablesButton", label: "Hide Playables Button", default: false },
          { id: "hideYoutubePanel", label: "Hide Youtube Panel", default: false },
          { id: "hideYoutubePremiumButton", label: "Hide YouTube Premium Button", default: false },
          { id: "hideYoutubeMusicButton", label: "Hide YouTube Music Button", default: false },
          { id: "hideYoutubeKidsButton", label: "Hide YouTube Kids Button", default: false },
          { id: "hideYoutubeLabsButton", label: "Hide YouTube Labs Button", default: false },
          { id: "hideMembershipsButton", label: "Hide Memberships Button", default: false },
          { id: "hideSettingsPanel", label: "Hide Settings Panel", default: false },
          { id: "hideSettingsButton", label: "Hide Settings Button", default: false },
          { id: "hideReportHistoryButton", label: "Hide Report History Button", default: false },
          { id: "hideHelpButton", label: "Hide Help Button", default: false },
          { id: "hideFeedbackButton", label: "Hide Feedback Button", default: false },
          { id: "hideSignInPromo", label: "Hide Sign In Promo", default: false },
          { id: "hideFooter", label: "Hide Footer", default: false },
        ]
      },
      {
        name: "Search",
        options: [
          { id: "hideShorts", label: "Hide Shorts", default: false },
          { id: "hidePeopleAlsoSearchFor", label: "Hide People Also Search For", default: false },
          { id: "hideAiSummaries", label: "Hide AI Summaries", default: false },
          { id: "hideChapters", label: "Hide Chapters", default: false },
          { id: "hideWatchedProgress", label: "Hide Watch Progress", default: false },
          { id: "hideAds", label: "Hide Ads", default: false },
          { id: "hideSearchChips", label: "Hide Filter Chips", default: false },
          { id: "hideOfficialCards", label: "Hide Official Cards", default: false },
          { id: "hideSearchShelves", label: "Hide Search Shelves", default: false },
        ]
      },
      {
        name: "Video",
        options: [
          { id: "hideTitle", label: "Hide Title", default: false },
          { id: "hideSubscribersCount", label: "Hide Subscribers Count", default: false },
          { id: "hideJoinButton", label: "Hide Join Button", default: false },
          { id: "hideSubscribeButton", label: "Hide Subscribe Button", default: false },
          { id: "hideSubscribedButton", label: "Hide Subscribed Button", default: false },
          { id: "hideLikesDislikesButton", label: "Hide Likes/Dislikes Button", default: false },
          { id: "hideShareButton", label: "Hide Share Button", default: false },
          { id: "hideAskButton", label: "Hide Ask Button", default: false },
          { id: "hideSaveButton", label: "Hide Save Button", default: false },
          { id: "hideThanksButton", label: "Hide Thanks Button", default: false },
          { id: "hideDownloadButton", label: "Hide Download Button", default: false },
          { id: "hideClipButton", label: "Hide Clip Button", default: false },
          { id: "hideReportButton", label: "Hide Report Button", default: false },
          { id: "hideCollaspedButton", label: "Hide Collasped Button", default: false },
          { id: "hideDescription", label: "Hide Description", default: false },
          { id: "hideLivePremiumChat", label: "Hide Live/Premium Chat", default: false },
          { id: "hideGameAndCategory", label: "Hide Game And Category", default: false },
          { id: "hideStore", label: "Hide Store", default: false },
          { id: "hideComments", label: "Hide Comments", default: false },
          { id: "hideCommentsAvatars", label: "Hide Comments Avatars", default: false },
          { id: "hideCommentsReplies", label: "Hide Comments Replies", default: false },
          { id: "hideAdPanel", label: "Hide Ad Panel", default: false },
          { id: "hideSuggestedVideosTabs", label: "Hide Suggested Videos Tabs", default: false },
          { id: "hideSuggestedShorts", label: "Hide Suggested Shorts", default: false },
          { id: "hideSuggestedVideos", label: "Hide Suggested Videos", default: false },
          { id: "hideEndscreenCards", label: "Hide Endscreen Cards", default: false },
          { id: "hideAmbientMode", label: "Hide Ambient Mode", default: false },
          { id: "hideMostReplayed", label: "Hide Most Replayed", default: false },
          { id: "hideAutoplayToggle", label: "Hide Autoplay Toggle", default: false },
          { id: "hideChapters", label: "Hide Chapters", default: false },
          { id: "hideCommentInput", label: "Hide Comment Input", default: false },
          { id: "hidePaidPromotion", label: "Hide Paid Promotion", default: false },
          { id: "hideWatchedProgress", label: "Hide Watch Progress", default: false },
          { id: "hideWatermark", label: "Hide Watermark", default: false },
          { id: "hideInfoCards", label: "Hide Info Cards", default: false },
          { id: "hideFullscreenGrid", label: "Hide Fullscreen Grid", default: false },
          { id: "hideTheaterButton", label: "Hide Theater Button", default: false },
          { id: "hideMiniplayerButton", label: "Hide Miniplayer Button", default: false },
          { id: "hideCastButton", label: "Hide Cast Button", default: false },
          { id: "hideNextButton", label: "Hide Next Button", default: false },
          { id: "hideSuggestedMixes", label: "Hide Suggested Mixes", default: false },
          { id: "hideSuggestedLive", label: "Hide Suggested Live", default: false },
          { id: "hideChannelInfo", label: "Hide Channel Info", default: false },
          { id: "hideCommentBadges", label: "Hide Comment Badges", default: false },
          { id: "hideShopButton", label: "Hide Shop Button", default: false },
          { id: "hideHypeButton", label: "Hide Hype Button", default: false },
        ]
      },
      {
        name: "Subscriptions",
        options: [
          { id: "hideShorts", label: "Hide Shorts", default: false },
          { id: "hideMostRelevant", label: "Hide Most Relevant", default: false },
          { id: "hideWatchedProgress", label: "Hide Watch Progress", default: false },
          { id: "hideWatchedVideos", label: "Hide Watched Videos", default: false },
          { id: "hideLiveVideos", label: "Hide Live & Upcoming", default: false },
          { id: "hideMembersOnly", label: "Hide Members-Only Videos", default: false },
          { id: "hideHeaderControls", label: "Hide Header Controls", default: false },
          { id: "videosPerRowAuto", label: "Video Per Row Auto", type: "checkbox", default: false },
          { id: "videosPerRow", label: "Video Per Row", type: "range", min: 3, max: 8, default: 3, clearOnReset: true },
        ]
      },
      {
        name: "Channel",
        options: [
          { id: "hideShorts", label: "Hide Shorts", default: false },
          { id: "hideTrailer", label: "Hide Autoplay Trailer", default: false },
          { id: "hideBanner", label: "Hide Banner", default: false },
          { id: "hidePosts", label: "Hide Posts", default: false },
          { id: "hideStore", label: "Hide Store", default: false },
          { id: "hideWatchedProgress", label: "Hide Watch Progress", default: false },
          { id: "videosPerRowAuto", label: "Video Per Row Auto", type: "checkbox", default: false },
          { id: "videosPerRow", label: "Video Per Row", type: "range", min: 3, max: 8, default: 3, clearOnReset: true },
        ]
      },
      {
        name: "Shorts",
        options: [
          { id: "redirectToWatch", label: "Redirect to Watch", default: false },
          { id: "hideNavArrows", label: "Hide Navigation Arrows", default: false },
          { id: "hideActionButtons", label: "Hide Action Buttons", default: false },
          { id: "hideOverlayInfo", label: "Hide Overlay Info", default: false },
        ]
      },
    ]
  },
  {
    regex: /twitch\.tv$/,
    siteKey: "twitch",
    prefix: "tw",
    categories: [
      {
        name: "Home",
        options: [
          { id: "hideAllStream", label: "Hide All Stream", default: false },
          { id: "hideCarousel", label: "Hide Carousel", default: false },
        ]
      },
      {
        name: "Header",
        options: [
          { id: "hideTwitchLogo", label: "Hide Twitch Logo", default: false },
          { id: "hideFollowing", label: "Hide Following", default: false },
          { id: "hideBrowse", label: "Hide Browse", default: false },
          { id: "hideMoreOptions", label: "Hide More Options", default: false },
          { id: "hideSearchBar", label: "Hide Search Bar", default: false },
          { id: "hideLunaIcon", label: "Hide Luna Icon", default: false },
          { id: "hideNotificationsIcon", label: "Hide Notifications Icon", default: false },
          { id: "hideWhispersIcon", label: "Hide Whispers Icon", default: false },
          { id: "hideBitsIcon", label: "Hide Bits Icon", default: false },
          { id: "hideTurboIcon", label: "Hide Turbo Icon", default: false },
          { id: "hideAccountIcon", label: "Hide Account Icon", default: false }
        ]
      },
      {
        name: "Sidebar",
        options: [
          { id: "hideFollowedChannels", label: "Hide Followed Channels", default: false },
          { id: "hideLiveChannels", label: "Hide Live Channels", default: false },
          { id: "hideRecommendedCategories", label: "Hide Recommended Categories", default: false },
        ]
      },
      {
        name: "Stream",
        options: [
          { id: "hideFollowButton", label: "Hide Follow Button", default: false },
          { id: "hideFollowedButton", label: "Hide Followed Button", default: false },
          { id: "hideNotificationButton", label: "Hide Notification Button", default: false },
          { id: "hideBitsButton", label: "Hide Bits Button", default: false },
          { id: "hideGiftButton", label: "Hide Gift Button", default: false },
          { id: "hideSubscribeButton", label: "Hide Subscribe Button", default: false },
          { id: "hideShareButton", label: "Hide Share Button", default: false },
          { id: "hideMoreOptionsButton", label: "Hide More Options Button", default: false },
          { id: "hideAboutPanel", label: "Hide About Panel", default: false },
          { id: "hideChannelPanels", label: "Hide Channel Panels", default: false },
        ]
      },
    ]
  },
  {
    regex: /bilibili\.com$/,
    siteKey: "bilibili",
    prefix: "bi",
    categories: [
      {
        name: "Home",
        options: [
          { id: "hideHeaderChannels", label: "Hide Header Channels", default: false },
          { id: "hideCustomerService", label: "Hide Customer Service", default: false }
        ]
      },
      {
        name: "Header",
        options: [
          { id: "hideBiliBiliHome", label: "Hide BiliBili Home", default: false },
          { id: "hideAnime", label: "Hide Anime", default: false },
          { id: "hideLive", label: "Hide Live", default: false },
          { id: "hideGame", label: "Hide Game", default: false },
          { id: "hideShop", label: "Hide Shop", default: false },
          { id: "hideManga", label: "Hide Manga", default: false },
          { id: "hideEsports", label: "Hide Esports", default: false },
          { id: "hideDownloadClient", label: "Hide Download Client", default: false },
          { id: "hideSearchBar", label: "Hide Search Bar", default: false },
          { id: "hideAccountAvatar", label: "Hide Account Avatar", default: false },
          { id: "hideBigMember", label: "Hide Big Member", default: false },
          { id: "hideMessage", label: "Hide Message", default: false },
          { id: "hideDynamic", label: "Hide Dynamic", default: false },
          { id: "hideFavorite", label: "Hide Favorite", default: false },
          { id: "hideHistory", label: "Hide History", default: false },
          { id: "hideCreatorCenter", label: "Hide Creator Center", default: false },
          { id: "hideUpload", label: "Hide Upload", default: false }
        ]
      },
      {
        name: "Video",
        options: [
          { id: "hidedanmuinput", label: "Hide Danmu Input", default: false },
          { id: "hidelikebutton", label: "Hide Like Button", default: false },
          { id: "hidecoinbutton", label: "Hide Coin Button", default: false },
          { id: "hidefavoritebutton", label: "Hide Favorite Button", default: false },
          { id: "hidesharebutton", label: "Hide Share Button", default: false },
          { id: "hidecomplaintbutton", label: "Hide Complaint Button", default: false },
          { id: "hidenotebutton", label: "Hide Note Button", default: false },
          { id: "hidemorebutton", label: "Hide More Button", default: false },
          { id: "hidedescription", label: "Hide Description", default: false },
          { id: "hidetags", label: "Hide Tags", default: false },
          { id: "hidecomments", label: "Hide Comments", default: false },
          { id: "hidesendmessage", label: "Hide Send Message", default: false },
          { id: "hidechargebutton", label: "Hide Charge Button", default: false },
          { id: "hidefollowbutton", label: "Hide Follow Button", default: false },
          { id: "hidefollowedbutton", label: "Hide Followed Button", default: false },
          { id: "hidedanmulist", label: "Hide Danmu List", default: false },
          { id: "hiderecommendedvideos", label: "Hide Recommended Videos", default: false }
        ]
      }
    ]
  }
];

document.addEventListener('DOMContentLoaded', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  if (!tab || !tab.url) return;

  const url = new URL(tab.url);
  const hostname = url.hostname;

  const siteNameEl = document.getElementById('site-name');
  const container = document.getElementById('options-container');
  const footer = document.querySelector('footer');
  const config = siteConfig.find(config => config.regex.test(hostname));

  if (config) {
    siteNameEl.textContent = config.siteKey;
    footer.style.display = 'flex';
    renderOptions(config.siteKey, config, container);
  } else {
    siteNameEl.textContent = "Unsupported Site";
    container.innerHTML = '<div class="empty-state">ZenMode is not available for this site yet.</div>';
    footer.style.display = 'none';
  }

  const copyDebugBtn = document.getElementById('copy-debug-btn');
  if (copyDebugBtn) {
    copyDebugBtn.addEventListener('click', () => {
      if (config) {
        copyDebugSnapshot(copyDebugBtn);
      }
    });
  }

  document.getElementById('reset-btn').addEventListener('click', () => {
    if (config) {
      resetSettings(config.siteKey, config);
    }
  });
});

async function renderOptions(siteKey, config, container) {
  container.innerHTML = '';

  const storageKey = `zm_settings_${siteKey}`;
  const result = await chrome.storage.local.get(storageKey);
  const currentSettings = result[storageKey] || {};

  config.categories.forEach(category => {
    const section = document.createElement('div');
    section.className = 'category-section';

    const header = document.createElement('div');
    header.className = 'category-header';

    const titleSpan = document.createElement('span');
    titleSpan.textContent = category.name;

    const arrowSpan = document.createElement('span');
    arrowSpan.className = 'arrow';
    arrowSpan.textContent = '▼';

    header.appendChild(titleSpan);
    header.appendChild(arrowSpan);

    const optionsGroup = document.createElement('div');
    optionsGroup.className = 'options-group';

    header.addEventListener('click', () => {
      const isHidden = getComputedStyle(optionsGroup).display === 'none';
      if (isHidden) {
        optionsGroup.style.display = 'block';
        header.classList.add('expanded');
      } else {
        optionsGroup.style.display = 'none';
        header.classList.remove('expanded');
      }
    });

    category.options.forEach(opt => {
      const fullId = `${config.prefix}_${category.name.toLowerCase()}_${opt.id}`;
      const inputType = opt.type || 'checkbox';

      const itemDiv = document.createElement('div');
      itemDiv.className = 'option-item';

      const labelSpan = document.createElement('span');
      labelSpan.className = 'option-label';
      labelSpan.textContent = opt.label;

      let inputControl;

      if (inputType === 'checkbox') {
        const labelSwitch = document.createElement('label');
        labelSwitch.className = 'switch';

        const input = document.createElement('input');
        input.type = 'checkbox';
        input.id = fullId;

        if (currentSettings.hasOwnProperty(fullId)) {
          input.checked = currentSettings[fullId];
        } else {
          input.checked = opt.default;
        }

        input.addEventListener('change', (e) => {
          saveSetting(siteKey, fullId, e.target.checked);
          updateUiState(siteKey, config);
        });

        const slider = document.createElement('span');
        slider.className = 'slider';

        labelSwitch.appendChild(input);
        labelSwitch.appendChild(slider);
        inputControl = labelSwitch;

      } else if (inputType === 'range') {
        const rangeContainer = document.createElement('div');
        rangeContainer.style.display = 'flex';
        rangeContainer.style.alignItems = 'center';
        rangeContainer.style.gap = '8px';

        const input = document.createElement('input');
        input.type = 'range';
        input.id = fullId;
        input.min = opt.min;
        input.max = opt.max;
        input.style.width = '100px';

        if (currentSettings.hasOwnProperty(fullId)) {
          input.value = currentSettings[fullId];
        } else {
          input.value = opt.default;
        }

        const valueDisplay = document.createElement('span');
        valueDisplay.textContent = input.value;
        valueDisplay.style.fontSize = '12px';
        valueDisplay.style.color = '#94a3b8';
        valueDisplay.style.minWidth = '12px';

        input.addEventListener('input', (e) => {
          valueDisplay.textContent = e.target.value;
          saveSetting(siteKey, fullId, e.target.value);
        });

        rangeContainer.appendChild(valueDisplay);
        rangeContainer.appendChild(input);
        inputControl = rangeContainer;
      }

      itemDiv.appendChild(labelSpan);
      itemDiv.appendChild(inputControl);

      optionsGroup.appendChild(itemDiv);
    });

    section.appendChild(header);
    section.appendChild(optionsGroup);
    container.appendChild(section);
  });

  updateUiState(siteKey, config);
}

function updateUiState(siteKey, config) {
  config.categories.forEach(category => {
    const catKey = category.name.toLowerCase();
    const autoCheckbox = document.getElementById(`${config.prefix}_${catKey}_videosPerRowAuto`);
    const sliderInput = document.getElementById(`${config.prefix}_${catKey}_videosPerRow`);

    if (autoCheckbox && sliderInput) {
      if (autoCheckbox.checked) {
        sliderInput.disabled = true;
        sliderInput.style.opacity = '0.5';
      } else {
        sliderInput.disabled = false;
        sliderInput.style.opacity = '1';
      }
    }
  });
}

async function saveSetting(siteKey, fullId, value) {
  const storageKey = `zm_settings_${siteKey}`;
  const result = await chrome.storage.local.get(storageKey);
  let settings = result[storageKey] || {};

  settings[fullId] = value;

  await chrome.storage.local.set({ [storageKey]: settings });

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) {
      chrome.tabs.sendMessage(tab.id, {
        type: "UPDATE_SETTINGS",
        settings: settings
      });
    }
  } catch (err) {
  }
}

async function resetSettings(siteKey, config) {
  const storageKey = `zm_settings_${siteKey}`;
  const defaultSettings = {};
  const messageSettings = {};

  config.categories.forEach(cat => {
    cat.options.forEach(opt => {
      const fullId = `${config.prefix}_${cat.name.toLowerCase()}_${opt.id}`;
      if (opt.clearOnReset) {
        messageSettings[fullId] = false;
      } else {
        defaultSettings[fullId] = opt.default;
        messageSettings[fullId] = opt.default;
      }
    });
  });

  await chrome.storage.local.set({ [storageKey]: defaultSettings });

  const container = document.getElementById('options-container');
  await renderOptions(siteKey, config, container);

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) {
      chrome.tabs.sendMessage(tab.id, {
        type: "UPDATE_SETTINGS",
        settings: messageSettings
      });
    }
  } catch (err) {
  }
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (err) {
    }
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  const ok = document.execCommand('copy');
  textarea.remove();
  return ok;
}

function showManualCopyFallback(payload) {
  let box = document.getElementById('debug-fallback');
  if (!box) {
    box = document.createElement('textarea');
    box.id = 'debug-fallback';
    box.readOnly = true;
    document.body.appendChild(box);
  }
  box.value = payload;
  box.focus();
  box.select();
}

async function copyDebugSnapshot(btn) {
  const defaultLabel = 'Copy Debug';
  btn.disabled = true;
  btn.textContent = 'Copying...';
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error('No active tab');

    const response = await chrome.tabs.sendMessage(tab.id, { type: "GET_DEBUG_SNAPSHOT" });
    if (!response?.ok || !response.snapshot) {
      throw new Error(response?.error || 'No debug snapshot returned');
    }

    const payload = JSON.stringify(response.snapshot, null, 2);
    const copied = await copyTextToClipboard(payload);
    if (copied) {
      document.getElementById('debug-fallback')?.remove();
      btn.classList.add('copied');
      btn.textContent = 'Copied!';
    } else {
      showManualCopyFallback(payload);
      btn.textContent = 'Press Ctrl+C';
    }
  } catch (err) {
    btn.textContent = 'Reload Tab';
  } finally {
    setTimeout(() => {
      btn.classList.remove('copied');
      btn.textContent = defaultLabel;
      btn.disabled = false;
    }, 2000);
  }
}
