import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'agency.ayb.app',
  appName: 'AYB',
  webDir: 'dist',
  backgroundColor: '#080B12',
  plugins: {
    BluetoothLe: {
      displayStrings: {
        scanning: 'Laser zoeken…',
        cancel: 'Annuleren',
        availableDevices: 'Lasers in de buurt',
        noDeviceFound: 'Geen laser gevonden',
      },
    },
  },
};

export default config;
