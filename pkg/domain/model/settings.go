package model

type SystemSettingUpdateDTO struct {
	Key   string `json:"key"`
	Value string `json:"value"`
}
type SystemSettingsUpdateReq struct {
	Settings []SystemSettingUpdateDTO `json:"settings"`
}
type SystemSettingDefaultDTO struct {
	Key         string `json:"key"`
	Value       string `json:"value"`
	Category    string `json:"category"`
	Description string `json:"description"`
}
type SystemSettingDefaultGroupsDTO struct {
	Basic        []SystemSettingDefaultDTO `json:"basic,omitempty"`
	Announcement []SystemSettingDefaultDTO `json:"announcement,omitempty"`
	Alipay       []SystemSettingDefaultDTO `json:"alipay,omitempty"`
	Wechat       []SystemSettingDefaultDTO `json:"wechat,omitempty"`
	Epay         []SystemSettingDefaultDTO `json:"epay,omitempty"`
}
type SystemSettingsDefaultsResp struct {
	General   []SystemSettingDefaultDTO     `json:"general"`
	Operation SystemSettingDefaultGroupsDTO `json:"operation"`
	Payment   SystemSettingDefaultGroupsDTO `json:"payment"`
	OAuth     SystemSettingDefaultGroupsDTO `json:"oauth"`
}

func DefaultSystemSettings() SystemSettingsDefaultsResp {
	return SystemSettingsDefaultsResp{
		General:   []SystemSettingDefaultDTO{{"siteName", "API 网关", "general", "网站名称"}, {"siteLogo", "", "general", "网站 Logo"}, {"contactEmail", "support@example.com", "general", "联系邮箱"}},
		Operation: SystemSettingDefaultGroupsDTO{Basic: []SystemSettingDefaultDTO{{"registrationEnabled", "true", "operation", "是否允许用户注册"}, {"defaultCredits", "1000", "operation", "新用户默认积分"}, {"defaultQps", "0", "operation", "默认每秒请求上限（0 不限）"}, {"maintenanceMode", "false", "operation", "是否开启维护模式"}}, Announcement: []SystemSettingDefaultDTO{{"announcementEnabled", "false", "operation", "是否启用公告"}, {"announcementContent", "", "operation", "公告内容"}}},
		Payment:   SystemSettingDefaultGroupsDTO{Basic: []SystemSettingDefaultDTO{{"alipayEnabled", "false", "payment", "是否开启支付宝直连"}, {"wechatEnabled", "false", "payment", "是否开启微信支付直连"}, {"creditPrice", "1", "payment", "每积分价格（元）"}, {"minRecharge", "10", "payment", "最低充值金额（元）"}, {"mockPaymentEnabled", "false", "payment", "是否启用模拟支付"}, {"mockPaymentAutoSuccess", "true", "payment", "模拟支付自动成功"}, {"mockPaymentDelay", "2000", "payment", "模拟支付延迟时间（毫秒）"}}, Alipay: []SystemSettingDefaultDTO{{"alipayAppId", "", "payment", "支付宝 AppID"}, {"alipayPrivateKey", "", "payment", "支付宝私钥"}, {"alipayPublicKey", "", "payment", "支付宝公钥"}, {"alipayNotifyUrl", "", "payment", "支付宝回调地址"}, {"alipayReturnUrl", "", "payment", "支付宝返回地址"}, {"alipaySandbox", "false", "payment", "支付宝沙箱模式"}}, Wechat: []SystemSettingDefaultDTO{{"wechatPayAppId", "", "payment", "微信支付 AppID"}, {"wechatPayMchId", "", "payment", "微信支付商户号"}, {"wechatPayApiKey", "", "payment", "微信支付 API 密钥"}, {"wechatPayPrivateKey", "", "payment", "微信支付私钥"}, {"wechatPayPublicKey", "", "payment", "微信支付公钥"}, {"wechatPayPaymentPublicKey", "", "payment", "微信支付平台公钥"}, {"wechatPayPublicKeyId", "", "payment", "微信支付公钥 ID"}, {"wechatPayNotifyUrl", "", "payment", "微信支付回调地址"}, {"wechatPayDebug", "false", "payment", "微信支付调试模式"}}, Epay: []SystemSettingDefaultDTO{{"epayEnabled", "false", "payment", "是否启用易支付（启用后支付宝/微信由易支付代收）"}, {"epayApiUrl", "", "payment", "易支付网关地址"}, {"epayPid", "", "payment", "易支付商户 ID（PID）"}, {"epayVersion", "v1", "payment", "易支付协议版本"}, {"epayKey", "", "payment", "易支付商户密钥（V1）"}, {"epayMerchantPrivateKey", "", "payment", "易支付商户 RSA 私钥（V2）"}, {"epayPlatformPublicKey", "", "payment", "易支付平台 RSA 公钥（V2）"}}},
		OAuth:     SystemSettingDefaultGroupsDTO{Basic: []SystemSettingDefaultDTO{{"githubOAuthClientId", "", "oauth", "GitHub OAuth App Client ID"}, {"githubOAuthClientSecret", "", "oauth", "GitHub OAuth App Client Secret"}, {"oidcProvider", "", "oauth", "自定义 OIDC 提供商配置"}, {"oauthProviders", "[]", "oauth", "自定义 OAuth 提供商配置"}}},
	}
}
