export type LeadCreatedEvent = {
  leadId: string;
  phone: string;
  name: string | null;
  email: string | null;
};
export type LeadDuplicateEvent = {
  leadId: string;
  phone: string;
  name: string | null;
};
export type MilestoneSlaExceededEvent = {
  leadId: string;
  phone: string;
  name: string | null;
  milestoneCode: string;
  deadline: string;
};
export type PaymentWaitingEvent = {
  leadId: string;
  phone: string;
  name: string | null;
  packageCode: string | null;
  addons: string[];
};
export type PaymentConfirmedEvent = {
  leadId: string;
  phone: string;
  name: string | null;
  packageCode: string | null;
  addons: string[];
};
export type EventMap = {
  leadCreated: LeadCreatedEvent;
  leadDuplicate: LeadDuplicateEvent;
  milestoneSlaExceeded: MilestoneSlaExceededEvent;
  paymentWaiting: PaymentWaitingEvent;
  paymentConfirmed: PaymentConfirmedEvent;
};
