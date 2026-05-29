export default {
  authUrl: 'https://www.facebook.com/v25.0/dialog/oauth',
  tokenUrl: 'https://graph.facebook.com/v25.0/oauth/access_token',
  scopes: 'public_profile,ads_management,ads_read,business_management,catalog_management,pages_read_engagement, pages_show_list',
  clientIdEnv: 'META_AD_AUTOMATION_APP_ID',
  clientSecretEnv: 'META_AD_AUTOMATION_SECRET',
  fieldMap: (data) => {
    const expiresIn = data.expires_in || data.expires; // Some versions use 'expires'
    const expiresAt = expiresIn ? Date.now() + (expiresIn * 1000) : null;
    return {
      meta_ad_automation_access_token: data.access_token,
      meta_ad_automation_expires_at: expiresAt,
      token_expires_at: expiresAt
    };
  },
  postAuthFetch: async (accessToken, axios) => {
    try {
      // 1. Get user info
      const meRes = await axios.get('https://graph.facebook.com/v25.0/me?fields=id,name,picture', {
        params: { access_token: accessToken }
      });
      const me = meRes.data;

      const personalInfo = [{
        name: me.name,
        id: me.id,
        pic: me.picture?.data?.url
      }];

      // 2. Get ad accounts
      const adAccountsRes = await axios.get('https://graph.facebook.com/v25.0/me/adaccounts?fields=name,account_id,id', {
        params: { access_token: accessToken }
      });

      const adAccounts = (adAccountsRes.data.data || []).map(acc => ({
        name: acc.name,
        id: acc.id,
        accountId: acc.account_id
      }));

      return {
        meta_ad_automation_user_id: me.id,
        META_AD_AUTOMATION_ACCOUNT_LIST: JSON.stringify(adAccounts),
        META_AD_AUTOMATION_PERSONAL_INFO: JSON.stringify(personalInfo)
      };
    } catch (err) {
      console.error('[Meta Ad Automation PostAuth] Error:', err.response?.data || err.message);
      return {};
    }
  }
};
