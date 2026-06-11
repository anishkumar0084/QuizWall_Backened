# 🚀 Production Deployment Checklist

**QuizWala Backend - Production Readiness**

---

## 📋 **PRE-DEPLOYMENT CHECKLIST**

### **1. Environment Configuration** ✅

- [ ] **Environment Variables**
  - [ ] All required `.env` variables set in production
  - [ ] No `.env` file committed to git (check `.gitignore`)
  - [ ] Database credentials secured (not hardcoded)
  - [ ] JWT secrets are strong (min 32 characters)
  - [ ] Redis password set and strong
  - [ ] Google OAuth credentials configured
  - [ ] Gemini API key configured
  - [ ] Cloudinary credentials set
  - [ ] Firebase Admin SDK credentials configured

- [ ] **Environment-Specific Settings**
  - [ ] `NODE_ENV=production` set
  - [ ] `CORS_ORIGIN` set to specific domain(s), not `*`
  - [ ] `PORT` configured for your hosting platform
  - [ ] `DB_SSL=true` if using cloud database
  - [ ] `REDIS_TLS=true` if using cloud Redis

### **2. Database Setup** ✅

- [ ] **PostgreSQL**
  - [ ] Production database created
  - [ ] All migrations applied: `npm run migrate`
  - [ ] Database connection pool size optimized (50 for production)
  - [ ] SSL enabled for database connection
  - [ ] Database backups configured
  - [ ] Admin user created: `npm run create-admin`

- [ ] **Indexes**
  - [ ] All performance indexes applied (020_comprehensive_performance_indexes_v2.sql)
  - [ ] Query performance tested with EXPLAIN ANALYZE
  - [ ] No missing indexes on foreign keys

- [ ] **Redis**
  - [ ] Production Redis instance configured
  - [ ] Redis persistence enabled (RDB/AOF)
  - [ ] Redis maxmemory policy set (allkeys-lru recommended)
  - [ ] Redis connection tested

### **3. Security** ✅

- [ ] **Authentication & Authorization**
  - [ ] JWT access token expiry: 15 minutes
  - [ ] JWT refresh token expiry: 7 days
  - [ ] Password hashing with bcrypt (salt rounds: 10)
  - [ ] Admin secret is strong and unique
  - [ ] Rate limiting enabled on all routes
  - [ ] Admin endpoints protected with rate limiter

- [ ] **Input Validation**
  - [ ] All user inputs validated with express-validator
  - [ ] SQL injection prevention (parameterized queries)
  - [ ] XSS prevention (input sanitization)
  - [ ] AI-generated content sanitized
  - [ ] File upload validation (avatar size, type)

- [ ] **HTTP Security**
  - [ ] Helmet.js middleware enabled
  - [ ] CORS configured with specific origins
  - [ ] HTTPS enforced (reverse proxy)
  - [ ] Security headers set (CSP, X-Frame-Options, etc.)
  - [ ] Request ID tracing enabled

### **4. Performance** ✅

- [ ] **Caching**
  - [ ] Redis caching implemented for:
    - [ ] Daily challenges
    - [ ] Category lists
    - [ ] User sessions
  - [ ] Cache invalidation strategy defined
  - [ ] TTL configured for all cache keys

- [ ] **Database Optimization**
  - [ ] Connection pooling configured (min: 5, max: 50)
  - [ ] Query optimization done
  - [ ] N+1 query issues resolved
  - [ ] Database indexes applied

- [ ] **Monitoring**
  - [ ] Performance monitoring middleware active
  - [ ] Slow request logging (>3s threshold)
  - [ ] Request ID tracing for distributed debugging

### **5. Testing** ✅

- [ ] **Test Coverage**
  - [ ] Unit tests passing: `npm test`
  - [ ] Integration tests passing (74 tests total)
  - [ ] Auth service tests (15 tests)
  - [ ] Shop service tests (14 tests)
  - [ ] Quiz service tests (21 tests)
  - [ ] Leaderboard service tests (18 tests)
  - [ ] Critical paths covered

- [ ] **Load Testing**
  - [ ] API endpoints load tested
  - [ ] Database can handle expected load
  - [ ] Redis can handle expected load
  - [ ] Concurrent user scenarios tested

### **6. Logging & Monitoring** ✅

- [ ] **Logging**
  - [ ] Winston logger configured for production
  - [ ] Log level set to `info` (not `debug`)
  - [ ] Logs structured (JSON format)
  - [ ] Error logs include stack traces
  - [ ] Request ID included in all logs
  - [ ] Sensitive data not logged (passwords, tokens)

- [ ] **Health Checks**
  - [ ] `/health` endpoint working (basic liveness)
  - [ ] `/health/ready` endpoint working (readiness with DB + Redis checks)
  - [ ] Health checks integrated with orchestrator (Kubernetes, ECS, etc.)

- [ ] **Alerting** (Optional but Recommended)
  - [ ] Error rate monitoring
  - [ ] Response time monitoring
  - [ ] Database connection monitoring
  - [ ] Redis connection monitoring
  - [ ] Disk space monitoring

### **7. Documentation** ✅

- [ ] **API Documentation**
  - [ ] Swagger UI accessible at `/api-docs` (dev/staging)
  - [ ] OpenAPI spec available at `/api-docs.json`
  - [ ] All endpoints documented
  - [ ] Request/response schemas defined
  - [ ] Authentication requirements documented

- [ ] **Developer Documentation**
  - [ ] README.md updated with setup instructions
  - [ ] Environment variables documented (`.env.example`)
  - [ ] Migration guide available
  - [ ] Deployment guide available

### **8. Error Handling** ✅

- [ ] **Error Middleware**
  - [ ] Centralized error handling active
  - [ ] HttpError class used consistently
  - [ ] 4xx errors for client issues
  - [ ] 5xx errors for server issues
  - [ ] Error responses include `success: false`
  - [ ] Request ID included in error responses

- [ ] **Graceful Degradation**
  - [ ] Redis failure doesn't crash app
  - [ ] AI service failure handled gracefully
  - [ ] External service failures logged

### **9. Build & Deployment** 

- [ ] **Build Process**
  - [ ] TypeScript compiles without errors: `npm run build`
  - [ ] Production dependencies installed: `npm ci --production`
  - [ ] No dev dependencies in production
  - [ ] Build output in `dist/` folder

- [ ] **Deployment**
  - [ ] Process manager configured (PM2, systemd, Docker)
  - [ ] Auto-restart on crash enabled
  - [ ] Graceful shutdown handling (SIGTERM, SIGINT)
  - [ ] Socket.IO gracefully disconnects on shutdown
  - [ ] Zero-downtime deployment strategy

- [ ] **Scaling**
  - [ ] Horizontal scaling tested (multiple instances)
  - [ ] Socket.IO sticky sessions configured
  - [ ] Redis pub/sub for Socket.IO multi-instance

### **10. Compliance & Legal** 

- [ ] **Data Privacy**
  - [ ] User data encrypted in transit (HTTPS)
  - [ ] User data encrypted at rest (database encryption)
  - [ ] Password reset OTPs expire (10 minutes)
  - [ ] Refresh tokens expire (7 days)
  - [ ] User deletion removes all personal data

- [ ] **Terms & Policies**
  - [ ] Terms of Service available
  - [ ] Privacy Policy available
  - [ ] GDPR compliance (if applicable)
  - [ ] Data retention policy defined

---

## 🚀 **DEPLOYMENT STEPS**

### **Step 1: Prepare Production Server**

```bash
# Install Node.js (v18 or higher)
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt-get install -y nodejs

# Install PostgreSQL (v14 or higher)
sudo apt-get install postgresql postgresql-contrib

# Install Redis
sudo apt-get install redis-server

# Install PM2 globally
sudo npm install -g pm2
```

### **Step 2: Clone & Setup**

```bash
# Clone repository
git clone <your-repo-url> /var/www/quizwala-backend
cd /var/www/quizwala-backend

# Install dependencies
npm ci --production

# Copy environment file
cp .env.example .env
nano .env  # Edit with production values

# Build TypeScript
npm run build
```

### **Step 3: Database Setup**

```bash
# Create database
sudo -u postgres psql
CREATE DATABASE quizwala_prod;
CREATE USER quizwala_user WITH PASSWORD 'your-strong-password';
GRANT ALL PRIVILEGES ON DATABASE quizwala_prod TO quizwala_user;
\q

# Run migrations
npm run migrate

# Create admin user
npm run create-admin
```

### **Step 4: Start Application**

```bash
# Start with PM2
pm2 start dist/server.js --name quizwala-api -i max

# Save PM2 process list
pm2 save

# Setup PM2 to start on system boot
pm2 startup
```

### **Step 5: Configure Reverse Proxy (Nginx)**

```nginx
server {
    listen 80;
    server_name api.quizwala.com;

    location / {
        proxy_pass http://localhost:5000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }

    # Socket.IO support
    location /socket.io/ {
        proxy_pass http://localhost:5000/socket.io/;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "Upgrade";
    }
}
```

### **Step 6: SSL Certificate (Let's Encrypt)**

```bash
sudo apt-get install certbot python3-certbot-nginx
sudo certbot --nginx -d api.quizwala.com
```

### **Step 7: Verify Deployment**

```bash
# Check health
curl https://api.quizwala.com/health
curl https://api.quizwala.com/health/ready

# Check logs
pm2 logs quizwala-api

# Monitor performance
pm2 monit
```

---

## 🔄 **POST-DEPLOYMENT**

- [ ] **Monitoring**
  - [ ] Health checks passing
  - [ ] No errors in logs
  - [ ] Database connections stable
  - [ ] Redis connections stable

- [ ] **Performance**
  - [ ] Response times acceptable (<200ms for most endpoints)
  - [ ] No memory leaks
  - [ ] CPU usage normal

- [ ] **Testing**
  - [ ] Smoke tests passing
  - [ ] Critical user flows working
  - [ ] Mobile app can connect
  - [ ] Admin panel can connect

- [ ] **Backup**
  - [ ] Database backup scheduled (daily)
  - [ ] Backup restoration tested
  - [ ] Disaster recovery plan documented

---

## 📊 **PRODUCTION METRICS**

**Target Performance**:
- Response Time: p95 < 200ms, p99 < 500ms
- Uptime: 99.9% (< 43 minutes downtime/month)
- Error Rate: < 0.1%
- Database Queries: < 50ms average
- Redis Operations: < 10ms average

**Capacity Planning**:
- 1000 concurrent users per instance
- 50 database connections per instance
- 10 Redis connections per instance
- Horizontal scaling: 2-10 instances

---

## 🛠️ **TROUBLESHOOTING**

### **Common Issues**

1. **Database Connection Failed**
   - Check `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD` in `.env`
   - Verify PostgreSQL is running: `sudo systemctl status postgresql`
   - Check firewall rules

2. **Redis Connection Failed**
   - Check `REDIS_HOST`, `REDIS_PORT` in `.env`
   - Verify Redis is running: `sudo systemctl status redis`
   - Check Redis password if configured

3. **High Memory Usage**
   - Check for memory leaks with `pm2 monit`
   - Review database connection pool size
   - Check Redis cache size
   - Consider adding swap space

4. **Slow Response Times**
   - Check slow query logs
   - Verify indexes are applied
   - Monitor database connections
   - Consider Redis caching for heavy queries

---

## ✅ **FINAL SIGN-OFF**

Before going live, ensure:
- [ ] All items in this checklist completed
- [ ] Staging environment tested thoroughly
- [ ] Load testing completed
- [ ] Security audit passed
- [ ] Team trained on monitoring and incident response
- [ ] Rollback plan documented
- [ ] On-call rotation scheduled

---

**Deployment Date**: _________________  
**Deployed By**: _________________  
**Verified By**: _________________

---

**🎉 Ready for Production!**
