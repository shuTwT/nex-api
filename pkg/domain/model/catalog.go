package model

type CatalogAPICreateReq struct {
	Details         *string               `json:"details"`
	RequestExample  *string               `json:"requestExample"`
	ResponseExample *string               `json:"responseExample"`
	Parameters      []CatalogParameterDTO `json:"parameters"`
	Responses       []CatalogResponseDTO  `json:"responses"`
	Name            string                `json:"name"`
	Alias           string                `json:"alias"`
	Description     string                `json:"description"`
	Endpoint        string                `json:"endpoint"`
	Method          string                `json:"method"`
	CategoryID      string                `json:"categoryId"`
	Pricing         *int                  `json:"pricing"`
	Documentation   *string               `json:"documentation"`
	PreScript       *string               `json:"preScript"`
	PostScript      *string               `json:"postScript"`
	IsActive        *bool                 `json:"isActive"`
}
type CatalogAPIUpdateReq struct {
	Details         *string               `json:"details"`
	RequestExample  *string               `json:"requestExample"`
	ResponseExample *string               `json:"responseExample"`
	Parameters      []CatalogParameterDTO `json:"parameters"`
	Responses       []CatalogResponseDTO  `json:"responses"`
	Name            *string               `json:"name"`
	Alias           *string               `json:"alias"`
	Description     *string               `json:"description"`
	Endpoint        *string               `json:"endpoint"`
	Method          *string               `json:"method"`
	CategoryID      *string               `json:"categoryId"`
	Pricing         *int                  `json:"pricing"`
	Documentation   *string               `json:"documentation"`
	PreScript       *string               `json:"preScript"`
	PostScript      *string               `json:"postScript"`
	IsActive        *bool                 `json:"isActive"`
}
type CatalogCategoryCreateReq struct {
	Name        string  `json:"name"`
	Description string  `json:"description"`
	Icon        *string `json:"icon"`
}
type CatalogCategoryUpdateReq struct {
	Name        *string `json:"name"`
	Description *string `json:"description"`
	Icon        *string `json:"icon"`
}
type CatalogCategoryDTO struct {
	ID          string  `json:"id"`
	Name        string  `json:"name"`
	Description string  `json:"description"`
	Icon        *string `json:"icon"`
}
type CatalogParameterDTO struct {
	Location     string `json:"location"`
	Example      string `json:"example"`
	ID           string `json:"id,omitempty"`
	APIID        string `json:"apiId,omitempty"`
	Name         string `json:"name,omitempty"`
	Type         string `json:"type,omitempty"`
	Required     bool   `json:"required"`
	Description  string `json:"description,omitempty"`
	DefaultValue string `json:"defaultValue,omitempty"`
}
type CatalogResponseDTO struct {
	Example     string `json:"example"`
	ID          string `json:"id,omitempty"`
	APIID       string `json:"apiId,omitempty"`
	Name        string `json:"name,omitempty"`
	Type        string `json:"type,omitempty"`
	Description string `json:"description,omitempty"`
}
type CatalogAPIDTO struct {
	ID            string              `json:"id"`
	Name          string              `json:"name"`
	Alias         string              `json:"alias"`
	Description   string              `json:"description"`
	Endpoint      string              `json:"endpoint"`
	Method        string              `json:"method"`
	CategoryID    string              `json:"categoryId"`
	Category      *CatalogCategoryDTO `json:"category,omitempty"`
	Pricing       int                 `json:"pricing"`
	Documentation *string             `json:"documentation"`
	PreScript     *string             `json:"preScript"`
	PostScript    *string             `json:"postScript"`
	IsActive      bool                `json:"isActive"`
	CallCount     int                 `json:"callCount"`
	CreatedAt     string              `json:"createdAt"`
	UpdatedAt     string              `json:"updatedAt"`
	CatalogDocumentation
}
type CatalogDocumentation struct {
	Details         string                `json:"details,omitempty"`
	RequestExample  string                `json:"requestExample,omitempty"`
	ResponseExample string                `json:"responseExample,omitempty"`
	Parameters      []CatalogParameterDTO `json:"parameters,omitempty"`
	Responses       []CatalogResponseDTO  `json:"responses,omitempty"`
}
type CatalogCategoryListResp struct {
	ID          string  `json:"id"`
	Name        string  `json:"name"`
	Description string  `json:"description"`
	Icon        *string `json:"icon"`
	APICount    int     `json:"apiCount"`
}
