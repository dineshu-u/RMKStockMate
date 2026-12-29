const express = require("express");
const app = express();
require('dotenv').config();
const mysql = require("mysql2");
const cors = require("cors");
let bodyParser = require('body-parser');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const purchaseRtr = require('./Routes/Purchase');
const Stocks = require('./Routes/Stocks');
const Dispatch = require('./Routes/Dispatch');
const addItems = require('./Routes/addItems');
const monthlyItem = require('./Routes/Monthly');
const categoryItem = require('./Routes/Category');
const categorycomp = require('./Routes/CategoryComparison');
const compareItem = require('./Routes/Comparison');
const graphItem = require('./Routes/graph');
const Itemwise = require('./Routes/ItemWise');
const Event = require('./Routes/event');
const eventPhotosRtr = require('./Routes/eventPhotos');
const attendanceRtr = require('./Routes/Attendance');
const eventItemsRtr = require('./Routes/eventItems');
const draftsRtr = require('./Routes/drafts');
// AI assistant service (Routes/Agent.js) is kept in the repo but currently
// UNMOUNTED: no client UI is shown and /ai/* is not reachable. To bring it
// back: uncomment this require and the app.use('/ai', ...) line below.
// const agentRtr = require('./Routes/Agent');
const emailsRtr = require('./Routes/Emails');
const recentlyDeletedRtr = require('./Routes/recentlyDeleted');
const orderListsRtr = require('./Routes/orderLists');
const { ensureSoftDeleteColumns, startTrashCleanup } = require('./utils/trash');
const { requireAuth } = require('./middleware/auth');
const db = require('./db');
app.use(cors());
app.use(express.json());
app.use(bodyParser.urlencoded({ extended: true }));

// Public health check (no auth needed).
app.get('/health', (req, res) => res.status(200).json({ status: 'ok' }));

// Every app/API route below requires a valid JWT (see middleware/auth.js).
app.use('/purchase', requireAuth, purchaseRtr);
app.use('/stocks', requireAuth, Stocks);
app.use('/dispatch', requireAuth, Dispatch);
app.use('/addItems', requireAuth, addItems);
app.use('/monthly', requireAuth, monthlyItem);
app.use('/category', requireAuth, categoryItem);
app.use('/comparison', requireAuth, compareItem);
app.use('/categorycomparison', requireAuth, categorycomp);
app.use('/item', requireAuth, Itemwise);
// Standalone photo albums (same router served under both prefixes).
app.use('/event/albums', requireAuth, eventPhotosRtr.albumsRouter);
app.use('/albums', requireAuth, eventPhotosRtr.albumsRouter);
// Event photos (mounted on the same /event prefix, before the event
// router; its /:eventId/photos paths do not collide with /addevent etc.).
app.use('/event', requireAuth, eventPhotosRtr);
app.use('/event', requireAuth, Event);
// Email selected gallery photos as attachments (POST /event-photos/send-email).
app.use('/event-photos', requireAuth, eventPhotosRtr.sendEmailRouter);
app.use('/graph', requireAuth, graphItem);
app.use('/attendance', requireAuth, attendanceRtr);
app.use('/eventItems', requireAuth, eventItemsRtr);
app.use('/drafts', requireAuth, draftsRtr);
// app.use('/ai', requireAuth, agentRtr); // AI assistant — disabled for now (see require above)
app.use('/emails', requireAuth, emailsRtr);
// 30-day Recently Deleted (Trash): restore / permanent-delete / empty
// for Purchase, Dispatch, Events and Gallery (see utils/trash.js).
app.use('/recently-deleted', requireAuth, recentlyDeletedRtr);
app.use('/order-lists', requireAuth, orderListsRtr);
// Note: vendor routes live under /event/vendors (protected above).

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  console.error(
    '[auth] FATAL: JWT_SECRET is not set in BackEnd/.env — login tokens cannot be issued or verified. ' +
      'Generate one (e.g. node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))") and add it to .env.'
  );
}

app.post('/login', (req, res) => {
  const { username, password } = req.body;
  db.query('SELECT * FROM users WHERE uname = ?', [username], (err, result) => {
    if (err) {
      return res.status(500).json({ message: 'Database error', err });
    }

    if (result.length === 0) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const user = result[0];

    bcrypt.compare(password, user.pass, (err, isMatch) => {
      if (!isMatch) {
        return res.status(401).json({ message: 'Invalid credentials' });
      }

      if (!JWT_SECRET) {
        console.error('[auth] JWT_SECRET is not set — cannot issue a login token.');
        return res.status(500).json({ message: 'Authentication is not configured on the server.' });
      }


      const token = jwt.sign({ id: user.id, role: user.role,uname:user.uname }, JWT_SECRET, { expiresIn: '365d' });
      return res.json({ token, role: user.role,uname:user.uname });
    });
  });
});
// Signup is locked down once an Admin exists: creating further accounts
// then requires a valid admin token. With no Admin yet (fresh install),
// the first signup is allowed so the system can be bootstrapped.
const requireAuthIfAdminExists = async (req, res, next) => {
  try {
    const [[row]] = await db.promise().query(
      "SELECT COUNT(*) AS count FROM users WHERE role = 'Admin'"
    );
    if (Number(row?.count || 0) > 0) {
      return requireAuth(req, res, next);
    }
    return next();
  } catch (err) {
    console.error('Error checking existing admins:', err);
    return res.status(500).json({ message: 'Database error' });
  }
};
app.post('/signup', requireAuthIfAdminExists, (req, res) => {
  const { username, password, role } = req.body;


  db.query('SELECT * FROM users WHERE uname = ?', [username], (err, result) => {
    if (err) {
      return res.status(500).json({ message: 'Database error', err });
    }

    if (result.length > 0) {
      return res.status(400).json({ message: 'Username already exists' });
    }

    const hashedPassword = bcrypt.hashSync(password, 10);

    db.query('INSERT INTO users (uname, pass, role) VALUES (?, ?, ?)', [username, hashedPassword, role], (err, result) => {
      if (err) {
        return res.status(500).json({ message: 'Error inserting user', err });
      }

      return res.status(201).json({ message: 'User created', role });
    });
  });
});

// Defaults to the port the app has always used; overridable so an automated
// check can start its own instance without disturbing a running dev server.
const PORT = Number(process.env.PORT) || 3002;

// Bind on all interfaces (0.0.0.0) so the app and its photos are reachable
// from phones on the same Wi-Fi/LAN, not just from this machine.
// Soft-delete columns (migration 013) + 30-day trash purge: ensure the
// columns exist on startup, purge anything expired right away, then
// re-run the purge every 24 hours (see utils/trash.js).
ensureSoftDeleteColumns().catch((err) =>
  console.error('[trash] Could not ensure deleted_at columns on startup:', err.message)
);
startTrashCleanup();

app.listen(PORT, '0.0.0.0',()=>{
  console.log(`You r up on port ${PORT}!!!`);
})

const path = require('path');
// Event photo files (public so <img> tags can load them without an
// Authorization header; filenames are unguessable <event>_<ts>_<random>).
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));
app.use('/uploads', (req, res) => res.status(404).json({ message: 'Photo not found.' }));
app.use(express.static(path.join(__dirname, '../FrontEnd/MessManagement/dist')));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, '../FrontEnd/MessManagement/dist/index.html')));