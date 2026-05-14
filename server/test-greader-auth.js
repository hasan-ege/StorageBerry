const axios = require('axios');

// TEST AYARLARI (Kendi bilgilerinizle güncelleyebilirsiniz)
const BASE_URL = 'http://localhost:5000/freshrss/api/greader.php';
const USERNAME = 'admin'; // veya test kullanıcınız
const PASSWORD = 'admin'; // şifreniz
const API_KEY = ''; // App ayarlarından aldığınız anahtarı buraya koyun (opsiyonel)

async function testAuth() {
  console.log('--- GReader API Auth Testi Baslatiliyor ---');

  // 1. ClientLogin Testi (Şifre ile)
  try {
    console.log('\n[1] ClientLogin (Şifre) deneniyor...');
    const res = await axios.post(`${BASE_URL}/accounts/ClientLogin`, 
      `Email=${USERNAME}&Passwd=${PASSWORD}`, 
      { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
    );
    console.log('✅ Basarili! Token:', res.data.split('Auth=')[1]?.trim());
  } catch (e) {
    console.log('❌ Başarısız:', e.response?.status, e.response?.data);
  }

  // 2. ClientLogin Testi (API Key ile)
  if (API_KEY) {
    try {
      console.log('\n[2] ClientLogin (API Key) deneniyor...');
      const res = await axios.post(`${BASE_URL}/accounts/ClientLogin`, 
        `Email=${USERNAME}&Passwd=${API_KEY}`, 
        { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
      );
      console.log('✅ Basarili! Token:', res.data.split('Auth=')[1]?.trim());
    } catch (e) {
      console.log('❌ Başarısız:', e.response?.status, e.response?.data);
    }
  }

  // 3. Basic Auth Testi (Uygulamaların çoğu bunu kullanır)
  try {
    console.log('\n[3] Basic Auth (Şifre) deneniyor...');
    const auth = Buffer.from(`${USERNAME}:${PASSWORD}`).toString('base64');
    const res = await axios.get(`${BASE_URL}/reader/api/0/user-info`, {
      headers: { 'Authorization': `Basic ${auth}` }
    });
    console.log('✅ Basarili! UserID:', res.data.userId);
  } catch (e) {
    console.log('❌ Başarısız:', e.response?.status, e.response?.data);
  }

  if (API_KEY) {
    try {
      console.log('\n[4] Basic Auth (API Key) deneniyor...');
      const auth = Buffer.from(`${USERNAME}:${API_KEY}`).toString('base64');
      const res = await axios.get(`${BASE_URL}/reader/api/0/user-info`, {
        headers: { 'Authorization': `Basic ${auth}` }
      });
      console.log('✅ Basarili! UserID:', res.data.userId);
    } catch (e) {
      console.log('❌ Başarısız (MUHTEMEL SORUN BURADA):', e.response?.status, e.response?.data);
    }
  }
}

testAuth();
