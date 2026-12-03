const config = {
  appId: 'com.muselink.companion',
  appName: 'MuseLink',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    cleartext: true,
    allowNavigation: [
      'muse.ai',
      '*.muse.ai',
      '*.meta.ai',
      '*.meta.com',
      'accounts.meta.com',
    ],
  },
  android: {
    allowMixedContent: true,
    captureInput: true,
    webContentsDebuggingEnabled: false,
    appendUserAgent: 'MuseLinkAndroid/1.2.0',
  },
};

export default config;
