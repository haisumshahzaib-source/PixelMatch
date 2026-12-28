// ============================================================
// PixelMatch - Seed 50 Users (Pakistani names, complete profiles)
// 26 clients and 24 photographers (12 contractors, 12 freelancers), each
// with every user field set, plus a verified photographer profile and an
// availability calendar for photographers. Nothing is deleted.
//
// Safe to re-run: accounts are matched by email and updated in place;
// an existing account's password is never changed.
//
//   node scripts/seed-users.js            dry run: prints what would be written
//   node scripts/seed-users.js --apply    write to MONGODB_URI
//
//   SEED_USER_PASSWORD   password for newly created accounts
//                        (default PixelMatch@2026; printed at the end)
//
// Seeded accounts carry isSeedAccount: true. The email service never sends
// them mail, because the addresses are made up and may belong to real people.
// No bookings, payments, or reviews are created, so ratings start at 0.
// Profile pictures: node scripts/seed-avatars.js --apply (existing accounts).
// ============================================================

const dns = require("node:dns");
dns.setDefaultResultOrder("ipv4first");
try {
  dns.setServers(["8.8.8.8", "8.8.4.4"]);
} catch (_) { /* keep system DNS */ }

const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "../.env") });
const mongoose = require("mongoose");
const User = require("../models/User");
const PhotographerProfile = require("../models/PhotographerProfile");
const AvailabilityCalendar = require("../models/AvailabilityCalendar");
const { ROLES } = require("../utils/constants");
const { seedAvatarFor } = require("../utils/seedAvatars");

const DEFAULT_PASSWORD = "PixelMatch@2026";
const DAY = 24 * 60 * 60 * 1000;

// ------------------------------------------------------------
// Reference data
// ------------------------------------------------------------
const CITIES = {
  Lahore:     { code: "lhr", lat: 31.5204, lng: 74.3587, areas: ["Gulberg", "DHA Phase 5", "Johar Town", "Model Town"] },
  Karachi:    { code: "khi", lat: 24.8607, lng: 67.0011, areas: ["Clifton", "DHA Phase 6", "Gulshan-e-Iqbal", "PECHS"] },
  Islamabad:  { code: "isb", lat: 33.6844, lng: 73.0479, areas: ["F-7", "E-11", "G-11", "Bahria Enclave"] },
  Rawalpindi: { code: "rwp", lat: 33.5651, lng: 73.0169, areas: ["Saddar", "Bahria Town", "Satellite Town"] },
  Faisalabad: { code: "fsd", lat: 31.4504, lng: 73.1350, areas: ["Peoples Colony", "Madina Town", "D Ground"] },
  Multan:     { code: "mul", lat: 30.1575, lng: 71.5249, areas: ["Cantt", "Gulgasht", "Shah Rukn-e-Alam"] },
  Peshawar:   { code: "psh", lat: 34.0151, lng: 71.5249, areas: ["Hayatabad", "University Town", "Saddar"] },
  Quetta:     { code: "qta", lat: 30.1798, lng: 66.9750, areas: ["Jinnah Town", "Samungli Road", "Cantt"] },
  Sialkot:    { code: "skt", lat: 32.4945, lng: 74.5229, areas: ["Cantt", "Paris Road", "Model Town"] },
  Hyderabad:  { code: "hyd", lat: 25.3960, lng: 68.3578, areas: ["Latifabad", "Qasimabad", "Saddar"] },
  Abbottabad: { code: "atd", lat: 34.1688, lng: 73.2215, areas: ["Jinnahabad", "Supply Bazaar", "Mandian"] },
  Gujranwala: { code: "grw", lat: 32.1877, lng: 74.1945, areas: ["Satellite Town", "Model Town", "Peoples Colony"] },
};

// [firstName, lastName, city, gender]
const CLIENTS = [
  ["Ayesha", "Khan", "Lahore", "f"], ["Hamza", "Qureshi", "Karachi", "m"], ["Fatima", "Malik", "Islamabad", "f"],
  ["Ali", "Raza", "Rawalpindi", "m"], ["Zainab", "Butt", "Lahore", "f"], ["Usman", "Chaudhry", "Faisalabad", "m"],
  ["Maryam", "Siddiqui", "Karachi", "f"], ["Bilal", "Ahmed", "Multan", "m"], ["Hira", "Javed", "Islamabad", "f"],
  ["Saad", "Mirza", "Lahore", "m"], ["Mahnoor", "Iqbal", "Sialkot", "f"], ["Fahad", "Sheikh", "Karachi", "m"],
  ["Sana", "Abbasi", "Abbottabad", "f"], ["Hassan", "Gillani", "Multan", "m"], ["Iqra", "Hashmi", "Rawalpindi", "f"],
  ["Talha", "Rana", "Gujranwala", "m"], ["Amna", "Shah", "Peshawar", "f"], ["Zeeshan", "Afridi", "Peshawar", "m"],
  ["Laiba", "Tariq", "Faisalabad", "f"], ["Danish", "Memon", "Hyderabad", "m"], ["Rabia", "Bukhari", "Lahore", "f"],
  ["Umer", "Farooq", "Islamabad", "m"], ["Kinza", "Aslam", "Karachi", "f"], ["Shahzaib", "Khattak", "Peshawar", "m"],
  ["Mehwish", "Baig", "Quetta", "f"], ["Waleed", "Anwar", "Lahore", "m"],
];

// [firstName, lastName, city, gender, role, categories, experience, basePrice]
const PHOTOGRAPHERS = [
  ["Mahad", "Hussain", "Islamabad", "m", "contractor", ["Wedding", "Portrait"], 9, 45000],
  ["Areeba", "Nadeem", "Lahore", "f", "contractor", ["Wedding", "Fashion"], 7, 55000],
  ["Junaid", "Akhtar", "Karachi", "m", "contractor", ["Corporate", "Event"], 11, 40000],
  ["Sidra", "Waheed", "Lahore", "f", "contractor", ["Fashion", "Commercial"], 8, 60000],
  ["Kamran", "Yousaf", "Rawalpindi", "m", "contractor", ["Wedding", "Event"], 12, 50000],
  ["Noor", "Fatima", "Karachi", "f", "contractor", ["Portrait", "Wedding"], 6, 35000],
  ["Imran", "Shahid", "Faisalabad", "m", "contractor", ["Wedding", "Corporate"], 10, 38000],
  ["Mehreen", "Zafar", "Islamabad", "f", "contractor", ["Commercial", "Product"], 7, 48000],
  ["Adnan", "Sabir", "Multan", "m", "contractor", ["Wedding", "Landscape"], 9, 32000],
  ["Saima", "Rashid", "Peshawar", "f", "contractor", ["Portrait", "Event"], 5, 28000],
  ["Faisal", "Kiani", "Sialkot", "m", "contractor", ["Product", "Commercial"], 8, 36000],
  ["Huma", "Latif", "Hyderabad", "f", "contractor", ["Wedding", "Portrait"], 6, 30000],
  ["Arslan", "Haider", "Lahore", "m", "freelancer", ["Event", "Portrait"], 4, 18000],
  ["Anam", "Saleem", "Karachi", "f", "freelancer", ["Fashion", "Portrait"], 3, 20000],
  ["Waqas", "Ali", "Islamabad", "m", "freelancer", ["Landscape", "Event"], 5, 16000],
  ["Rimsha", "Kazmi", "Rawalpindi", "f", "freelancer", ["Wedding", "Event"], 4, 22000],
  ["Shoaib", "Niazi", "Multan", "m", "freelancer", ["Corporate", "Event"], 6, 19000],
  ["Mariam", "Naqvi", "Lahore", "f", "freelancer", ["Product", "Commercial"], 3, 17000],
  ["Taimoor", "Jadoon", "Abbottabad", "m", "freelancer", ["Landscape", "Portrait"], 5, 15000],
  ["Alishba", "Rehman", "Faisalabad", "f", "freelancer", ["Wedding", "Portrait"], 2, 14000],
  ["Haris", "Mughal", "Gujranwala", "m", "freelancer", ["Event", "Wedding"], 4, 16000],
  ["Sundas", "Jamil", "Quetta", "f", "freelancer", ["Portrait", "Landscape"], 3, 15000],
  ["Owais", "Durrani", "Peshawar", "m", "freelancer", ["Corporate", "Product"], 5, 18000],
  ["Fiza", "Ansari", "Hyderabad", "f", "freelancer", ["Event", "Fashion"], 2, 13000],
];

const img = (id) => `https://images.unsplash.com/${id}?w=1200&auto=format&fit=crop&q=80`;
const PORTFOLIO = {
  Wedding:    [["photo-1519741497674-611481863552", "Baraat entrance"], ["photo-1511895426328-dc8714191300", "Couple portrait at sunset"]],
  Fashion:    [["photo-1469334031218-e382a71b716b", "Lawn collection campaign"], ["photo-1445205170230-053b83016050", "Studio lookbook"]],
  Portrait:   [["photo-1534528741775-53994a69daeb", "Natural light portrait"], ["photo-1507003211169-0a1dd7228f2d", "Executive headshot"]],
  Corporate:  [["photo-1511578314322-379afb476865", "Conference keynote"], ["photo-1500648767791-00dcc994a43e", "Leadership portrait"]],
  Event:      [["photo-1511578314322-379afb476865", "Annual gala coverage"], ["photo-1511895426328-dc8714191300", "Mehndi night"]],
  Product:    [["photo-1523275335684-37898b6baf30", "Watch product shoot"], ["photo-1445205170230-053b83016050", "Apparel flat lay"]],
  Commercial: [["photo-1469334031218-e382a71b716b", "Brand campaign"], ["photo-1523275335684-37898b6baf30", "E-commerce catalogue"]],
  Landscape:  [["photo-1506744038136-46273834b3fb", "Northern areas at dawn"], ["photo-1506744038136-46273834b3fb", "Lake reflections"]],
};

const BIO = {
  Wedding: "documenting Mehndi, Baraat and Walima with a candid, story-first style",
  Fashion: "shooting lawn, bridal and pret campaigns for Pakistani labels",
  Portrait: "creating natural-light portraits for families, graduates and professionals",
  Corporate: "covering conferences, product launches and executive headshots",
  Event: "covering birthdays, concerts and cultural festivals",
  Product: "producing clean e-commerce and catalogue photography",
  Commercial: "producing advertising and brand campaigns",
  Landscape: "photographing the mountains and valleys of northern Pakistan",
};

const EQUIPMENT = [
  [{ category: "Camera", name: "Sony A7 IV", specs: ["33MP full frame", "Dual card slots"] },
   { category: "Lenses", name: "Sony G Master set", specs: ["24-70mm f/2.8", "85mm f/1.4"] },
   { category: "Lights", name: "Godox AD200 Pro", specs: ["2x strobes", "Softboxes"] }],
  [{ category: "Camera", name: "Canon EOS R6 Mark II", specs: ["24MP full frame", "In-body stabilisation"] },
   { category: "Lenses", name: "Canon RF L series", specs: ["24-105mm f/4", "50mm f/1.2"] },
   { category: "Drone", name: "DJI Mini 4 Pro", specs: ["4K60 video", "Obstacle sensing"] }],
  [{ category: "Camera", name: "Nikon Z6 III", specs: ["24.5MP full frame", "6K video"] },
   { category: "Lenses", name: "Nikkor Z set", specs: ["24-120mm f/4", "70-200mm f/2.8"] },
   { category: "Lights", name: "Aputure Amaran 200x", specs: ["Bi-colour LED", "Light dome"] }],
];

// ------------------------------------------------------------
// Builders (deterministic, so re-runs produce the same data)
// ------------------------------------------------------------
const slug = (s) => s.toLowerCase().replace(/[^a-z]/g, "");
const twoDigits = (i) => String(((i * 37) % 89) + 10);
const emailFor = (first, last, city, i) => `${slug(first)}${slug(last)}.${CITIES[city].code}${twoDigits(i)}@gmail.com`;
// Pakistani mobile format: +92 3NN NNNNNNN (Jazz/Zong/Telenor/Ufone prefixes).
const PREFIXES = ["300", "301", "303", "305", "312", "315", "321", "323", "331", "333", "345", "346"];
const phoneFor = (i) => `+92 ${PREFIXES[i % PREFIXES.length]} ${String(2000000 + (((i + 11) * 1299709) % 7900000)).padStart(7, "0")}`;
const avatarFor = (first, last, gender) =>
  `https://ui-avatars.com/api/?name=${encodeURIComponent(`${first} ${last}`)}&size=256&bold=true&format=png&background=${gender === "f" ? "be185d" : "1d4ed8"}&color=ffffff`;

const userDoc = ([first, last, city, gender], i, role, extra = {}) => ({
  firstName: first,
  lastName: last,
  fullName: `${first} ${last}`,
  email: emailFor(first, last, city, i),
  phone: phoneFor(i),
  role,
  // Realistic AI-generated face (scripts/data/seed-avatars.json); initials if none.
  avatar: seedAvatarFor(emailFor(first, last, city, i)) || avatarFor(first, last, gender),
  googleId: null,
  isEmailVerified: true,
  isActive: true,
  isSuspended: false,
  suspensionReason: null,
  isBlocked: false,
  failedLoginAttempts: 0,
  lockUntil: null,
  lastLogin: new Date(Date.now() - ((i * 13) % 20) * DAY - ((i * 7) % 24) * 3600 * 1000),
  activeRole: null,
  activeMode: role === ROLES.ADMIN ? null : role,
  fcmTokens: [],
  isSeedAccount: true,
  ...extra,
});

const profileDoc = (row, i) => {
  const [first, last, city, , role, categories, experience, basePrice] = row;
  const c = CITIES[city];
  const area = c.areas[i % c.areas.length];
  const main = categories[0];
  const portfolio = categories.flatMap((cat) => PORTFOLIO[cat]).slice(0, 4).map(([id, caption], k) => ({
    url: img(id),
    publicId: `pixelmatch/seed/${slug(first)}${slug(last)}_${k + 1}`,
    caption,
  }));
  const contractor = role === "contractor";
  const packages = contractor
    ? [
        { title: `${main} Essential`, description: `Coverage of one ${main.toLowerCase()} session in ${city}.`, price: basePrice, durationHours: 4, deliverables: ["150+ edited photos", "Online gallery", "Delivery in 10 days"] },
        { title: `${main} Premium`, description: "Full-day coverage with a second shooter.", price: Math.round(basePrice * 1.8), durationHours: 8, deliverables: ["400+ edited photos", "Second shooter", "Printed album (30 pages)"] },
        { title: "Signature Collection", description: "Multi-day events with team coverage and prints.", price: Math.round(basePrice * 3), durationHours: 16, deliverables: ["800+ edited photos", "Two photographers", "Two canvas prints", "Highlight reel"] },
      ]
    : [
        { title: `${main} Half Day`, description: `Freelance ${main.toLowerCase()} coverage, solo or as part of a team.`, price: basePrice, durationHours: 4, deliverables: ["100+ edited photos", "RAW files on request"] },
        { title: `${main} Full Day`, description: "Full-day freelance coverage.", price: Math.round(basePrice * 1.7), durationHours: 8, deliverables: ["250+ edited photos", "Delivery in 7 days"] },
      ];
  const submitted = new Date(Date.now() - (60 + i * 3) * DAY);
  return {
    bio: `${contractor ? "Lead photographer" : "Freelance photographer"} based in ${area}, ${city}, ${BIO[main]}. ${experience} years of experience${categories[1] ? `, also available for ${categories[1].toLowerCase()} shoots` : ""}.`,
    categories,
    experience,
    basePrice,
    priceDescription: `Packages from PKR ${basePrice.toLocaleString("en-PK")}. Travel outside ${city} is charged separately.`,
    location: {
      city,
      country: "Pakistan",
      coordinates: { lat: c.lat, lng: c.lng },
      geo: { type: "Point", coordinates: [c.lng, c.lat] },
    },
    phone: phoneFor(100 + i),
    website: "",
    portfolio,
    packages,
    equipment: EQUIPMENT[i % EQUIPMENT.length],
    verificationStatus: "VERIFIED",
    verificationNote: "Portfolio reviewed.",
    verificationSubmittedAt: submitted,
    verifiedAt: new Date(submitted.getTime() + 2 * DAY),
    currentRole: role,
    isProfileComplete: true,
  };
};

const calendarDoc = (i) => {
  const workingDays = i % 2 === 0
    ? ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
    : ["Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  const dates = [3, 6, 10, 14, 21].map((d, k) => ({
    date: new Date(start.getTime() + (d + (i % 3)) * DAY),
    status: k === 2 ? "blocked" : "available",
    bookingId: null,
    startTime: k === 2 ? null : "10:00",
    endTime: k === 2 ? null : "20:00",
    notes: k === 2 ? "Personal leave" : "",
  }));
  return { workingDays, workingHours: { startTime: i % 2 ? "11:00" : "10:00", endTime: "21:00" }, dates };
};

// ------------------------------------------------------------
// Upsert
// ------------------------------------------------------------
// Account state that admins, the app, or the user change after seeding.
// Set only when an account is created; a re-run never resets it.
const STATE_FIELDS = ["isActive", "isSuspended", "suspensionReason", "isBlocked", "failedLoginAttempts", "lockUntil", "lastLogin", "fcmTokens", "activeMode", "avatar", "phone"];

const upsertUser = async (doc, password, apply) => {
  const existing = await User.findOne({ email: doc.email });
  if (!apply) return { user: existing || new User(doc), created: !existing };
  if (existing) {
    const update = { ...doc };
    for (const field of STATE_FIELDS) delete update[field];
    existing.set(update);
    await existing.save();
    return { user: existing, created: false };
  }
  const user = new User({ ...doc, password });
  await user.save();
  return { user, created: true };
};

const run = async () => {
  const apply = process.argv.includes("--apply");
  const password = process.env.SEED_USER_PASSWORD || DEFAULT_PASSWORD;
  const uri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!uri) throw new Error("MONGODB_URI is not set.");
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 20000 });

  // Never touch a real account that happens to use one of these addresses:
  // check them all before writing anything (dry run included).
  const allEmails = [
    ...CLIENTS.map((row, i) => emailFor(row[0], row[1], row[2], i)),
    ...PHOTOGRAPHERS.map((row, j) => emailFor(row[0], row[1], row[2], CLIENTS.length + j)),
  ];
  const clashes = await User.find({ email: { $in: allEmails }, isSeedAccount: { $ne: true } }, { email: 1 }).lean();
  if (clashes.length) {
    throw new Error(`These addresses already belong to real (non-seeded) accounts; nothing was written: ${clashes.map((c) => c.email).join(", ")}`);
  }

  const emails = new Set();
  const clients = [];
  const photographers = [];
  let created = 0;

  for (const [i, row] of CLIENTS.entries()) {
    const doc = userDoc(row, i, ROLES.CLIENT);
    emails.add(doc.email);
    const res = await upsertUser(doc, password, apply);
    clients.push(res.user);
    created += res.created ? 1 : 0;
  }

  for (const [j, row] of PHOTOGRAPHERS.entries()) {
    const i = CLIENTS.length + j;
    const doc = userDoc(row, i, ROLES.PHOTOGRAPHER, { activeRole: row[4] });
    emails.add(doc.email);
    const res = await upsertUser(doc, password, apply);
    created += res.created ? 1 : 0;
    const user = res.user;
    photographers.push(user);
    if (!apply) continue;

    const profile = await PhotographerProfile.findOneAndUpdate(
      { user: user._id },
      { $set: { user: user._id, ...profileDoc(row, j) } },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    );
    if (String(user.photographerProfile) !== String(profile._id)) {
      user.photographerProfile = profile._id;
      await user.save();
    }
    await AvailabilityCalendar.findOneAndUpdate(
      { photographer: user._id },
      { $set: { photographer: user._id, ...calendarDoc(j) } },
      { upsert: true, new: true, runValidators: true }
    );
  }

  if (emails.size !== CLIENTS.length + PHOTOGRAPHERS.length) throw new Error("Duplicate seed emails.");

  // Follows: each client follows 3 photographers; each photographer follows 2 peers.
  if (apply) {
    const follow = new Map(photographers.map((p) => [String(p._id), new Set()]));
    const following = new Map();
    clients.forEach((c, i) => {
      const targets = [0, 1, 2].map((k) => photographers[(i * 5 + k * 7) % photographers.length]);
      following.set(String(c._id), targets.map((t) => t._id));
      targets.forEach((t) => follow.get(String(t._id)).add(String(c._id)));
    });
    photographers.forEach((p, i) => {
      const targets = [1, 2].map((k) => photographers[(i + k * 3) % photographers.length]).filter((t) => !t._id.equals(p._id));
      following.set(String(p._id), targets.map((t) => t._id));
      targets.forEach((t) => follow.get(String(t._id)).add(String(p._id)));
    });
    // Additive, so follows made by real users (or removed by seeded users in the app) are not undone on a re-run.
    for (const u of [...clients, ...photographers]) {
      await User.updateOne(
        { _id: u._id, isSeedAccount: true },
        { $addToSet: { following: { $each: following.get(String(u._id)) || [] }, followers: { $each: [...(follow.get(String(u._id)) || [])] } } }
      );
    }
  }

  console.log(`${apply ? "Seeded" : "Would seed"} ${CLIENTS.length} clients and ${PHOTOGRAPHERS.length} photographers ` +
    `(${PHOTOGRAPHERS.filter((p) => p[4] === "contractor").length} contractors, ${PHOTOGRAPHERS.filter((p) => p[4] === "freelancer").length} freelancers).`);
  console.log(`${created} ${apply ? "created" : "to create"}, ${CLIENTS.length + PHOTOGRAPHERS.length - created} ${apply ? "updated" : "to update"}.`);
  console.log("Sample logins:");
  for (const u of [clients[0], clients[1], photographers[0], photographers[12]]) console.log(`  ${u.role.padEnd(12)} ${u.email}`);
  if (created) console.log(`Password for new accounts: ${apply ? password : "(set on --apply)"}`);
  if (!apply) console.log("\nDry run: nothing was written. Re-run with --apply.");
};

if (require.main === module) {
  run()
    .then(() => mongoose.disconnect())
    .catch(async (err) => {
      console.error("Failed:", err.message);
      await mongoose.disconnect().catch(() => {});
      process.exit(1);
    });
}

module.exports = { run, CLIENTS, PHOTOGRAPHERS, userDoc, profileDoc, calendarDoc, emailFor };
