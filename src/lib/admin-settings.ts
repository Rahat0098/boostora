export type PaymentMethod = 'bKash' | 'Nagad' | 'Rocket' | 'USDT';
export type SettingSectionId = 'general' | 'branding' | 'orders' | 'payments' | 'notifications' | 'maintenance';

export interface AdminSettings {
  general: { websiteName: string; websiteUrl: string; supportEmail: string; defaultCurrency: string; timezone: string };
  branding: { logoPath: string; faviconPath: string; primaryColor: string };
  orders: { minimumOrderAmount: number; minimumWalletDeposit: number; newOrdersEnabled: boolean; massOrdersEnabled: boolean; autoBoostEnabled: boolean };
  payments: { enabledMethods: Record<PaymentMethod, boolean>; instructions: string; minimumDeposit: number; maximumDeposit: number };
  notifications: { orderPending: boolean; orderProcessing: boolean; orderCompleted: boolean; orderFailed: boolean; depositSubmitted: boolean; depositApproved: boolean; depositRejected: boolean; supportNewTicket: boolean; supportCustomerReply: boolean; supportAdminReply: boolean };
  maintenance: { enabled: boolean; message: string };
}

export interface AdminSettingsService {
  getSettings(): AdminSettings;
  saveSettings(settings: AdminSettings): AdminSettings;
  resetSettings(): AdminSettings;
}

const defaultSettings: AdminSettings = {
  general: { websiteName: 'Boostora', websiteUrl: 'https://boostora.example', supportEmail: 'support@boostora.example', defaultCurrency: 'USD', timezone: 'Asia/Dhaka' },
  branding: { logoPath: '/brand/boostora-logo.svg', faviconPath: '/favicon.svg', primaryColor: '#55c98b' },
  orders: { minimumOrderAmount: 1, minimumWalletDeposit: 5, newOrdersEnabled: true, massOrdersEnabled: true, autoBoostEnabled: false },
  payments: { enabledMethods: { bKash: true, Nagad: true, Rocket: false, USDT: false }, instructions: 'Submit your payment reference with the deposit request. An admin must review and approve it before any demo status changes.', minimumDeposit: 5, maximumDeposit: 5000 },
  notifications: { orderPending: true, orderProcessing: true, orderCompleted: true, orderFailed: true, depositSubmitted: true, depositApproved: true, depositRejected: true, supportNewTicket: true, supportCustomerReply: true, supportAdminReply: true },
  maintenance: { enabled: false, message: 'Boostora is undergoing scheduled maintenance. Please check back shortly.' },
};

function copySettings(value: AdminSettings): AdminSettings {
  return { ...value, general: { ...value.general }, branding: { ...value.branding }, orders: { ...value.orders }, payments: { ...value.payments, enabledMethods: { ...value.payments.enabledMethods } }, notifications: { ...value.notifications }, maintenance: { ...value.maintenance } };
}

/** Development-only volatile settings adapter; intentionally has no persistence or integration calls. */
export class DevelopmentAdminSettingsService implements AdminSettingsService {
  private settings = copySettings(defaultSettings);
  getSettings(): AdminSettings { return copySettings(this.settings); }
  saveSettings(settings: AdminSettings): AdminSettings { this.settings = copySettings(settings); return this.getSettings(); }
  resetSettings(): AdminSettings { this.settings = copySettings(defaultSettings); return this.getSettings(); }
}

export const adminSettingsService: AdminSettingsService = new DevelopmentAdminSettingsService();
