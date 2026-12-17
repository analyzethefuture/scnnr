export interface CapacitorConfig {
  appId: string;
  appName: string;
  webDir: string;
  bundledWebRuntime: boolean;
  server: {
    androidScheme: string;
    iosScheme: string;
  };
  plugins: {
    CapacitorSQLite: {
      iosDatabaseLocation: string;
      iosIsEncryption: boolean;
      androidIsEncryption: boolean;
    };
    Camera: {
      presentationStyle: 'fullscreen' | 'popover';
    };
    LocalNotifications: {
      smallIcon: string;
      iconColor: string;
    };
  };
}

const config: CapacitorConfig = {
  appId: 'ai.smartreceipt.vault',
  appName: 'SmartReceipt AI',
  webDir: '../dist',
  bundledWebRuntime: false,
  server: {
    androidScheme: 'https',
    iosScheme: 'https',
  },
  plugins: {
    CapacitorSQLite: {
      iosDatabaseLocation: 'Library/CapacitorDatabase',
      iosIsEncryption: true,
      androidIsEncryption: true,
    },
    Camera: {
      presentationStyle: 'fullscreen',
    },
    LocalNotifications: {
      smallIcon: 'ic_stat_receipt',
      iconColor: '#0F766E',
    },
  },
};

export default config;
