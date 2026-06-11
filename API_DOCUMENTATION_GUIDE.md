# 📚 API Documentation Guide

**QuizWala Backend - Interactive API Documentation with Swagger**

---

## 🌟 **Overview**

QuizWala backend provides **interactive API documentation** powered by Swagger UI and OpenAPI 3.0 specification. This allows developers to:

- 🔍 Explore all available endpoints
- 📖 View request/response schemas
- 🧪 Test APIs directly from browser
- 🔐 Authenticate and test protected endpoints
- 📥 Download OpenAPI spec for client generation

---

## 🚀 **Accessing Swagger UI**

### **Development**

```bash
# Start the backend server
npm run dev

# Open Swagger UI in browser
http://localhost:5000/api-docs
```

### **Staging**

```
https://staging-api.quizwala.com/api-docs
```

### **Production**

⚠️ **Swagger UI is DISABLED in production** for security reasons. Use the OpenAPI spec instead:

```
https://api.quizwala.com/api-docs.json
```

---

## 📖 **How to Use Swagger UI**

### **1. Explore Endpoints**

- Endpoints are organized by **tags** (Authentication, Quiz, Profile, Shop, etc.)
- Click on any endpoint to expand details
- View:
  - HTTP method (GET, POST, PATCH, DELETE)
  - Request parameters
  - Request body schema
  - Response schemas
  - Possible error codes

### **2. Authenticate**

Many endpoints require authentication. Follow these steps:

#### **Step 1: Get Access Token**

1. Expand **Authentication > POST /v1/auth/register** (or login)
2. Click **"Try it out"**
3. Fill in request body:
   ```json
   {
     "email": "test@example.com",
     "password": "password123",
     "name": "Test User",
     "studyGoal": "neet"
   }
   ```
4. Click **"Execute"**
5. Copy the `accessToken` from response

#### **Step 2: Authorize Swagger**

1. Click the **"Authorize"** button (top right)
2. Paste your access token in the **bearerAuth** field
3. Click **"Authorize"**
4. Click **"Close"**

Now all authenticated endpoints will include your token! 🎉

### **3. Test Endpoints**

1. Find the endpoint you want to test
2. Click **"Try it out"**
3. Fill in required parameters/body
4. Click **"Execute"**
5. View response:
   - Status code
   - Response body
   - Headers
   - Request duration

---

## 🔐 **Authentication Types**

### **1. Bearer Token (JWT)**

**Used for**: Most user endpoints

**How to use**:
```http
Authorization: Bearer <your-access-token>
```

**Example**:
```bash
curl -H "Authorization: Bearer eyJhbGc..." \
  https://api.quizwala.com/v1/profile/me
```

### **2. Admin Secret**

**Used for**: Admin endpoints

**How to use**:
```http
X-Admin-Secret: <admin-secret-key>
```

**Example**:
```bash
curl -H "X-Admin-Secret: your-admin-secret" \
  https://api.quizwala.com/v1/admin/users
```

### **3. Anonymous Access**

**Used for**: Some quiz endpoints (with X-Device-Id)

**How to use**:
```http
X-Device-Id: <unique-device-identifier>
```

---

## 📚 **API Endpoint Categories**

### **1. Authentication** 🔐

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/v1/auth/register` | POST | Register new user |
| `/v1/auth/login` | POST | Login with email/password |
| `/v1/auth/google` | POST | Login with Google OAuth |
| `/v1/auth/me` | GET | Get current user profile |
| `/v1/auth/refresh-token` | POST | Refresh access token |
| `/v1/auth/logout` | POST | Logout and revoke token |
| `/v1/auth/forgot-password` | POST | Request password reset OTP |
| `/v1/auth/verify-otp` | POST | Verify OTP code |
| `/v1/auth/reset-password` | POST | Reset password with OTP |

### **2. Quiz** 🎯

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/v1/quiz/questions` | GET | Get quiz questions by category |
| `/v1/quiz/submit` | POST | Submit quiz answers |
| `/v1/quiz/score` | POST | Submit score (anonymous) |
| `/v1/quiz/daily-challenge` | GET | Get today's daily challenge |
| `/v1/quiz/daily-challenge/status` | GET | Check daily challenge status |
| `/v1/quiz/history` | GET | Get quiz history |
| `/v1/quiz/category-stats` | GET | Get category-wise stats |
| `/v1/quiz/practice-mistakes` | GET | Get questions answered incorrectly |

### **3. Profile** 👤

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/v1/profile/me` | GET | Get user profile |
| `/v1/profile/me` | PATCH | Update profile |
| `/v1/profile/me/avatar` | POST | Upload avatar |
| `/v1/profile/me/achievements` | GET | Get achievements |
| `/v1/profile/me/daily-reward/claim` | POST | Claim daily reward |
| `/v1/profile/me/rewarded-ad-bonus` | POST | Claim ad reward |

### **4. Shop** 🛒

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/v1/profile/me/shop/purchase` | POST | Purchase power-up with gems |
| `/v1/profile/me/shop/consume` | POST | Consume a power-up |

**Available Items**:
- `fifty_fifty` - Eliminate 2 wrong options (50 gems)
- `skip` - Skip current question (30 gems)
- `double_dip` - Two answer attempts (40 gems)
- `time_freeze` - Freeze timer (45 gems)
- `lives_refill` - Refill all lives (100 gems)

### **5. Leaderboard** 🏆

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/v1/leaderboard` | GET | Get global/study goal leaderboard |
| `/v1/leaderboard/my-rank` | GET | Get current user's rank |

### **6. Battle** ⚔️

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/v1/battle/stats` | GET | Get online users count |

Real-time battles use **Socket.IO** (WebSocket) - not HTTP REST.

### **7. Admin** 🔧

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/v1/admin/users` | GET | List all users |
| `/v1/admin/users/:id` | GET | Get user details |
| `/v1/admin/users/:id/ban` | POST | Ban a user |
| `/v1/admin/questions` | GET | List questions |
| `/v1/admin/questions` | POST | Create question |
| `/v1/admin/questions/:id` | PATCH | Update question |
| `/v1/admin/questions/:id` | DELETE | Delete question |

---

## 🧪 **Testing Examples**

### **Example 1: Get Quiz Questions**

**Request**:
```http
GET /v1/quiz/questions?categoryId=abc123&difficulty=easy&count=10
Authorization: Bearer <token>
```

**Response**:
```json
{
  "success": true,
  "data": {
    "sessionId": "session-uuid",
    "questions": [
      {
        "id": "q1",
        "question": "What is the capital of France?",
        "options": ["London", "Paris", "Berlin", "Madrid"],
        "difficulty": "easy"
      }
    ]
  }
}
```

### **Example 2: Submit Quiz**

**Request**:
```http
POST /v1/quiz/submit
Authorization: Bearer <token>
Content-Type: application/json

{
  "sessionId": "session-uuid",
  "answers": [
    {
      "questionId": "q1",
      "answer": "B",
      "timeTaken": 8
    }
  ]
}
```

**Response**:
```json
{
  "success": true,
  "data": {
    "score": 100,
    "correct": 1,
    "wrong": 0,
    "totalQuestions": 1,
    "breakdown": [...]
  }
}
```

### **Example 3: Purchase Shop Item**

**Request**:
```http
POST /v1/profile/me/shop/purchase
Authorization: Bearer <token>
Content-Type: application/json

{
  "itemId": "fifty_fifty"
}
```

**Response**:
```json
{
  "success": true,
  "data": {
    "gemsRemaining": 450,
    "inventory": {
      "fifty_fifty": 1,
      "skip": 0
    }
  }
}
```

---

## 🛠️ **Client SDK Generation**

You can generate client SDKs in multiple languages using the OpenAPI spec:

### **1. Download OpenAPI Spec**

```bash
curl https://api.quizwala.com/api-docs.json > openapi.json
```

### **2. Generate Client**

**TypeScript/JavaScript**:
```bash
npx @openapitools/openapi-generator-cli generate \
  -i openapi.json \
  -g typescript-axios \
  -o ./generated-client
```

**Python**:
```bash
openapi-generator-cli generate \
  -i openapi.json \
  -g python \
  -o ./generated-client
```

**Kotlin (Android)**:
```bash
openapi-generator-cli generate \
  -i openapi.json \
  -g kotlin \
  -o ./generated-client
```

**Swift (iOS)**:
```bash
openapi-generator-cli generate \
  -i openapi.json \
  -g swift5 \
  -o ./generated-client
```

---

## 📝 **Common Response Formats**

### **Success Response**

```json
{
  "success": true,
  "data": { ... }
}
```

### **Error Response**

```json
{
  "success": false,
  "message": "Error description",
  "code": "ERROR_CODE"
}
```

### **Common HTTP Status Codes**

| Code | Meaning | Example |
|------|---------|---------|
| 200 | Success | Request successful |
| 201 | Created | User registered |
| 400 | Bad Request | Validation error |
| 401 | Unauthorized | Invalid/missing token |
| 403 | Forbidden | Insufficient permissions |
| 404 | Not Found | Resource doesn't exist |
| 409 | Conflict | Email already exists |
| 429 | Too Many Requests | Rate limit exceeded |
| 500 | Server Error | Internal server error |

---

## 🔍 **Advanced Features**

### **Pagination**

Most list endpoints support pagination:

```http
GET /v1/admin/users?page=2&limit=50
```

**Response includes**:
```json
{
  "success": true,
  "data": {
    "items": [...],
    "page": 2,
    "limit": 50,
    "total": 1500
  }
}
```

### **Filtering**

Some endpoints support filtering:

```http
GET /v1/leaderboard?studyGoal=neet
GET /v1/quiz/questions?categoryId=abc&difficulty=hard
```

### **Rate Limiting**

All endpoints are rate-limited:

- **General**: 100 requests / 15 minutes
- **Auth**: 10 requests / 15 minutes
- **Quiz Submit**: 30 requests / 15 minutes
- **Admin**: 30 requests / 15 minutes

**Rate limit headers**:
```http
X-RateLimit-Limit: 100
X-RateLimit-Remaining: 95
X-RateLimit-Reset: 1620000000
```

### **Request Tracing**

Every request gets a unique ID for debugging:

**Request header**:
```http
X-Request-ID: a1b2c3d4-e5f6-7890-abcd-ef1234567890
```

**Response header**:
```http
X-Request-ID: a1b2c3d4-e5f6-7890-abcd-ef1234567890
```

Use this ID when reporting issues!

---

## 🤝 **Contributing to Documentation**

To add/update API documentation:

1. **Add JSDoc comments** to route files:

```typescript
/**
 * @openapi
 * /v1/endpoint:
 *   post:
 *     summary: Endpoint description
 *     tags: [Category]
 *     requestBody:
 *       ...
 *     responses:
 *       200:
 *         description: Success
 */
router.post('/endpoint', controller);
```

2. **Update schemas** in `src/config/swagger.ts`

3. **Test in Swagger UI**: `http://localhost:5000/api-docs`

4. **Verify build**: `npm run build`

---

## 🐛 **Troubleshooting**

### **Issue: Swagger UI not loading**

**Solution**:
1. Check `NODE_ENV` is not `production`
2. Restart server: `npm run dev`
3. Clear browser cache

### **Issue: "Unauthorized" on authenticated endpoint**

**Solution**:
1. Verify access token is valid (not expired)
2. Check token is in "Authorization: Bearer <token>" format
3. Click "Authorize" button in Swagger UI
4. Try refreshing token with `/v1/auth/refresh-token`

### **Issue: 429 Too Many Requests**

**Solution**:
1. Wait for rate limit to reset (15 minutes)
2. Use fewer requests in development
3. Implement client-side rate limiting

---

## 📞 **Support**

- **Documentation Issues**: Open GitHub issue
- **API Bugs**: Contact backend team
- **Feature Requests**: Submit via GitHub Discussions

---

**🎉 Happy API Testing!**
