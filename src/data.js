export const COLLEGE = "Madan Mohan Malaviya University of Technology";
export const ROLES = {
  Student: "Udit",
  Warden: "Dr. Meera Nair",
  "Hostel Worker": "Ramesh Kumar",
  "Mess Staff": "Sunita Devi",
  "Security Guard": "Vikram Singh",
  "Event Coordinator": "Priya Das",
  Administrator: "Anil Verma",
};
export const HOSTEL = "Tagore Bhawan";
export const PASSWORD = "demo123";
export const MODULES = [
  ["", "Dashboard"],
  ["gate", "Gate & attendance"],
  ["hostel-gate", "Hostel Gate", "https://hostelcheckin.vercel.app/admin"],
  ["students", "Students"],
  ["applications", "Applications"],
  ["hostel", "Hostel Management"],
  ["mess", "Mess Management"],
  ["fees", "Fees & Payments"],
  ["complaints", "Complaints"],
  ["notices", "Notices & Events"],
  ["contacts", "Contacts"],
  ["assistant", "Help assistant"],
];
const common = ["", "notices", "contacts", "assistant"];
export const ACCESS = {
  Student: MODULES.map((m) => m[0]).filter(
    (k) => k !== "gate" && k !== "hostel-gate" && k !== "students" && k !== "hostel",
  ),
  Warden: MODULES.map((m) => m[0]).filter((k) => k !== "gate"),
  Administrator: MODULES.map((m) => m[0]).filter((k) => k !== "gate"),
  "Hostel Worker": [...common, "complaints"],
  "Mess Staff": [...common, "mess"],
  "Security Guard": [...common, "hostel", "applications"],
  "Event Coordinator": common,
};
