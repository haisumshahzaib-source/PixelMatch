# PixelMatch — Operations & Incident Response Runbook (T13.5)

This runbook establishes standard operating procedures (SOPs) for site reliability, incident management, disaster recovery, secret rotations, and deployment rollbacks for the PixelMatch platform.

---

## 1. Severity Classifications & Incident Response

| Severity | Definition | Response SLA | Escalation Target |
| :--- | :--- | :--- | :--- |
| **P1 — Critical** | Complete platform outage, payment processing down, database unreachable, or security breach. | < 15 minutes | Lead Backend & Infra Engineer |
| **P2 — Major** | Degraded performance, AI service unavailable (fallback active), chat WebSocket degraded, or single persona blocked. | < 1 hour | Duty Engineer |
| **P3 — Minor** | UI glitch, cosmetic bug, non-critical notification delay, minor reporting inaccuracy. | < 24 hours | Product Engineering Sprint |

### P1 Incident Triage Checklist:
1. **Verify Health Endpoints**:
   ```bash
   curl -i https://<RENDER_BACKEND_URL>/health
   curl -i https://<RENDER_BACKEND_URL>/ready
   ```
   - Check if response is HTTP 200 with `database: "connected"`. If HTTP 503, MongoDB Atlas is unreachable or pool is exhausted.
2. **Inspect Render Application Logs**:
   - Check Render dashboard for `Unhandled Promise Rejection`, `MongoServerError`, or `Fatal error`.
3. **Inspect Atlas Metrics**:
   - Review Atlas dashboard for CPU spike (>90%), memory pressure, or connection saturation (>500 connections).

---

## 2. Disaster Recovery & Database Backups

### Automated Atlas Backups
- PixelMatch uses MongoDB Atlas managed replica sets with Continuous Cloud Backups (Point-in-Time Recovery enabled for 7-day retention).
- To restore in Atlas Console:
  1. Go to **Database Deployments** -> Click Cluster Name.
  2. Select **Backup** tab -> Choose snapshot or point-in-time restore point.
  3. Select **Restore to a New Cluster** (recommended to verify before swapping connection string).

### Manual Backup (Pre-Major Release or Migration)
To take a manual snapshot using `mongodump`:
```bash
# 1. Export entire database to local compressed archive
mongodump --uri="<MONGODB_URI>" --gzip --archive=pixelmatch_backup_$(date +%Y%m%d_%H%M%S).gz

# 2. Verify archive integrity
ls -lh pixelmatch_backup_*.gz
```

### Manual Restoration
To restore from an archive using `mongorestore`:
```bash
# CAUTION: Test against staging environment first
mongorestore --uri="<TARGET_MONGODB_URI>" --gzip --archive=pixelmatch_backup_<TIMESTAMP>.gz --drop
```

---

## 3. Secret Rotation Procedures

### A. JWT Secret Keys Rotation
When rotating `JWT_SECRET`, `JWT_ACCESS_SECRET`, or `JWT_REFRESH_SECRET`:
1. Generate new 64-character cryptographic secrets:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
2. Update the environment variables in Render:
   - Setting new secrets will cause currently issued access tokens to fail validation upon expiry (15-minute lifespan).
   - Users will be prompted to re-authenticate or refresh their sessions seamlessly.

### B. Stripe Secret Key & Webhook Secret Rotation
1. In Stripe Dashboard, navigate to **Developers** -> **API keys**.
2. Create a new Restricted Key with permissions: `Charges (write)`, `PaymentIntents (write)`, `Transfers (write)`.
3. Update `STRIPE_SECRET_KEY` in Render environment variables.
4. For webhook secret:
   - Add new webhook endpoint in Stripe.
   - Update `STRIPE_WEBHOOK_SECRET` in Render.
   - Verify with test event from Stripe CLI.
   - Delete the old webhook endpoint in Stripe.

### C. MongoDB Atlas Database User Password Rotation
1. In MongoDB Atlas, go to **Database Access**.
2. Click **Edit** on `pixelmatch_app_user` -> **Auto-generate secure password** -> Copy password.
3. Update `MONGODB_URI` in Render web service.
4. Click **Save Changes** in Render to trigger automatic redeployment with zero downtime.

---

## 4. Rollback Procedures

### Frontend Rollback (Vercel)
Vercel keeps immutable deployment artifacts for every Git commit:
1. Open [Vercel Dashboard](https://vercel.com/) -> Select `pixelmatch-frontend`.
2. Navigate to **Deployments**.
3. Locate the last known good deployment.
4. Click the **...** menu -> Select **Instant Rollback**.
5. Traffic shifts globally in < 5 seconds without rebuilding.

### Backend & AI Microservice Rollback (Render)
1. In [Render Dashboard](https://dashboard.render.com/) -> Select `pixelmatch-backend` or `pixelmatch-ai-service`.
2. Go to **Events** -> View the deployment history.
3. Locate the prior stable deployment commit SHA.
4. Click **Rollback to this deploy**.
5. Render immediately switches traffic back to the prior container image.

---

## 5. Security & Audit Trail Inspection

PixelMatch maintains an immutable security audit log in the `AuditLog` collection:
- Every administrative state mutation (suspension, category modification, verification approval/rejection, booking override) writes an immutable record with:
  - `actorId`: User ID of the administrator
  - `action`: Specific mutation name (e.g. `USER_SUSPEND`, `APPROVE_PHOTOGRAPHER`)
  - `entityId` & `entityModel`: Target resource
  - `changes`: Pre- and post-mutation state diff
  - `metadata`: Client IP, user-agent, timestamp

To inspect administrative actions in MongoDB shell:
```javascript
// Query the 20 most recent administrative actions
db.auditlogs.find().sort({ createdAt: -1 }).limit(20).pretty()
```
