export type Role = "ADMIN" | "MANAGER" | "ASSOCIATE";
export type Org = "ADFLEX" | "ULTRA" | "MB" | "ADLFLEX" | "ADFFLEX" | "ADLFEX"; // legacy typo guard
export type OrgFixed = "ADFLEX" | "ULTRA" | "MB";

// dùng OrgFixed cho chuẩn đúng enum Spring
export type User = {
  id: string; // UUID
  username: string;
  email: string;
  role: Role;
  org: OrgFixed;
  passwordHash: string;
  initialPasswordHash: string;
  forceChangePassword: boolean;
  isActive: boolean;
  createdAt: string; // ISO
};
