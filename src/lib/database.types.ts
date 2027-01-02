
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "ads": {
                  Row: {
                    "angle": string,"campaign_id": string,"contacts": number | null,"counted_on": string | null,"number": number,"proposed": string,"spent_minor": number | null,"stopped_on": string | null,"text": string,"title": string,"used": boolean,"user_id": string,"written_by": string
                  }
                  ComputedFields: never
                  Insert: {
                    "angle": string,"campaign_id": string,"contacts"?: number | null,"counted_on"?: string | null,"number": number,"proposed": string,"spent_minor"?: number | null,"stopped_on"?: string | null,"text": string,"title": string,"used"?: boolean,"user_id"?: string,"written_by"?: string
                  }
                  Update: {
                    "angle"?: string,"campaign_id"?: string,"contacts"?: number | null,"counted_on"?: string | null,"number"?: number,"proposed"?: string,"spent_minor"?: number | null,"stopped_on"?: string | null,"text"?: string,"title"?: string,"used"?: boolean,"user_id"?: string,"written_by"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ads_user_id_campaign_id_fkey"
      columns: ["user_id","campaign_id"]
isOneToOne: false
      referencedRelation: "campaigns"
      referencedColumns: ["user_id","id"]
    }
                  ]
                },"assistant_days": {
                  Row: {
                    "cost_micros": number,"day": string,"kind": string,"messages": number,"refused": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cost_micros"?: number,"day": string,"kind"?: string,"messages"?: number,"refused"?: number,"user_id": string
                  }
                  Update: {
                    "cost_micros"?: number,"day"?: string,"kind"?: string,"messages"?: number,"refused"?: number,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"campaigns": {
                  Row: {
                    "arrives": string | null,"brings": string,"channel": string | null,"created_at": string,"daily": number | null,"does": string,"id": string,"loss_limit": number | null,"on_delivery": boolean | null,"problem": string,"product_id": string,"seen": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "arrives"?: string | null,"brings"?: string,"channel"?: string | null,"created_at"?: string,"daily"?: number | null,"does"?: string,"id": string,"loss_limit"?: number | null,"on_delivery"?: boolean | null,"problem"?: string,"product_id": string,"seen"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "arrives"?: string | null,"brings"?: string,"channel"?: string | null,"created_at"?: string,"daily"?: number | null,"does"?: string,"id"?: string,"loss_limit"?: number | null,"on_delivery"?: boolean | null,"problem"?: string,"product_id"?: string,"seen"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "campaigns_user_id_product_id_fkey"
      columns: ["user_id","product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["user_id","id"]
    }
                  ]
                },"corrections": {
                  Row: {
                    "about": string,"created_at": string,"id": string,"note": string | null,"product_id": string,"snapshot": NonNullable<Json>,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "about": string,"created_at"?: string,"id": string,"note"?: string | null,"product_id": string,"snapshot": NonNullable<Json>,"user_id"?: string
                  }
                  Update: {
                    "about"?: string,"created_at"?: string,"id"?: string,"note"?: string | null,"product_id"?: string,"snapshot"?: NonNullable<Json>,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "corrections_user_id_product_id_fkey"
      columns: ["user_id","product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["user_id","id"]
    }
                  ]
                },"entitlements": {
                  Row: {
                    "created_at": string,"granted": boolean,"granted_note": string | null,"granted_until": string | null,"purchase_active": boolean,"purchase_expires_at": string | null,"purchase_source": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"granted"?: boolean,"granted_note"?: string | null,"granted_until"?: string | null,"purchase_active"?: boolean,"purchase_expires_at"?: string | null,"purchase_source"?: string | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"granted"?: boolean,"granted_note"?: string | null,"granted_until"?: string | null,"purchase_active"?: boolean,"purchase_expires_at"?: string | null,"purchase_source"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"exchange_rates": {
                  Row: {
                    "base": string,"day": string,"fetched_at": string,"quote": string,"rate": number,"source": string
                  }
                  ComputedFields: never
                  Insert: {
                    "base": string,"day": string,"fetched_at"?: string,"quote": string,"rate": number,"source": string
                  }
                  Update: {
                    "base"?: string,"day"?: string,"fetched_at"?: string,"quote"?: string,"rate"?: number,"source"?: string
                  }
                  Relationships: [
                    
                  ]
                },"idea_lists": {
                  Row: {
                    "created_at": string,"day": string,"names": (string)[],"page": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"day": string,"names": (string)[],"page": string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"day"?: string,"names"?: (string)[],"page"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"invitations": {
                  Row: {
                    "created_at": string,"email": string,"note": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email": string,"note"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"email"?: string,"note"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"ledger_entries": {
                  Row: {
                    "amount_minor": number,"created_at": string,"currency": string,"day": string,"id": string,"main_minor": number,"note": string | null,"order_id": string | null,"product_id": string | null,"rate": number | null,"rate_day": string | null,"rate_source": string | null,"replaces": string | null,"reverses": string | null,"type": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_minor": number,"created_at"?: string,"currency": string,"day": string,"id": string,"main_minor": number,"note"?: string | null,"order_id"?: string | null,"product_id"?: string | null,"rate"?: number | null,"rate_day"?: string | null,"rate_source"?: string | null,"replaces"?: string | null,"reverses"?: string | null,"type": string,"user_id": string
                  }
                  Update: {
                    "amount_minor"?: number,"created_at"?: string,"currency"?: string,"day"?: string,"id"?: string,"main_minor"?: number,"note"?: string | null,"order_id"?: string | null,"product_id"?: string | null,"rate"?: number | null,"rate_day"?: string | null,"rate_source"?: string | null,"replaces"?: string | null,"reverses"?: string | null,"type"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ledger_entries_user_id_order_id_fkey"
      columns: ["user_id","order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["user_id","id"]
    },{
      foreignKeyName: "ledger_entries_user_id_product_id_fkey"
      columns: ["user_id","product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["user_id","id"]
    },{
      foreignKeyName: "ledger_entries_user_id_replaces_fkey"
      columns: ["user_id","replaces"]
isOneToOne: true
      referencedRelation: "ledger_entries"
      referencedColumns: ["user_id","id"]
    },{
      foreignKeyName: "ledger_entries_user_id_reverses_fkey"
      columns: ["user_id","reverses"]
isOneToOne: true
      referencedRelation: "ledger_entries"
      referencedColumns: ["user_id","id"]
    }
                  ]
                },"lessons": {
                  Row: {
                    "created_at": string,"id": string,"kind": string,"niche": string | null,"other_way": string,"points": number,"price_from": number | null,"reason": string | null,"source": string,"state": string,"text": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id": string,"kind": string,"niche"?: string | null,"other_way"?: string,"points": number,"price_from"?: number | null,"reason"?: string | null,"source": string,"state"?: string,"text": string,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"kind"?: string,"niche"?: string | null,"other_way"?: string,"points"?: number,"price_from"?: number | null,"reason"?: string | null,"source"?: string,"state"?: string,"text"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"meta_ads": {
                  Row: {
                    "ad_number": number | null,"meta_ad": string,"name": string,"place": string | null,"product_id": string | null,"seen_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ad_number"?: number | null,"meta_ad": string,"name": string,"place"?: string | null,"product_id"?: string | null,"seen_at"?: string,"user_id": string
                  }
                  Update: {
                    "ad_number"?: number | null,"meta_ad"?: string,"name"?: string,"place"?: string | null,"product_id"?: string | null,"seen_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "meta_ads_user_id_product_id_fkey"
      columns: ["user_id","product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["user_id","id"]
    }
                  ]
                },"meta_days": {
                  Row: {
                    "amount_minor": number,"chats": number,"clicks": number,"currency": string,"day": string,"main_minor": number | null,"meta_ad": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_minor": number,"chats"?: number,"clicks"?: number,"currency": string,"day": string,"main_minor"?: number | null,"meta_ad": string,"user_id": string
                  }
                  Update: {
                    "amount_minor"?: number,"chats"?: number,"clicks"?: number,"currency"?: string,"day"?: string,"main_minor"?: number | null,"meta_ad"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "meta_days_user_id_meta_ad_fkey"
      columns: ["user_id","meta_ad"]
isOneToOne: false
      referencedRelation: "meta_ads"
      referencedColumns: ["user_id","meta_ad"]
    }
                  ]
                },"meta_links": {
                  Row: {
                    "account": string | null,"account_name": string | null,"asked_at": string | null,"currency": string | null,"has_key": boolean,"key_ends_on": string | null,"read_at": string | null,"since": string | null,"timezone": string | null,"trouble": string | null,"trouble_at": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account"?: string | null,"account_name"?: string | null,"asked_at"?: string | null,"currency"?: string | null,"has_key"?: boolean,"key_ends_on"?: string | null,"read_at"?: string | null,"since"?: string | null,"timezone"?: string | null,"trouble"?: string | null,"trouble_at"?: string | null,"user_id": string
                  }
                  Update: {
                    "account"?: string | null,"account_name"?: string | null,"asked_at"?: string | null,"currency"?: string | null,"has_key"?: boolean,"key_ends_on"?: string | null,"read_at"?: string | null,"since"?: string | null,"timezone"?: string | null,"trouble"?: string | null,"trouble_at"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"meta_written": {
                  Row: {
                    "day": string,"entry_id": string | null,"id": string,"product_id": string | null,"said_at": string | null,"user_id": string,"whose": string
                  }
                  ComputedFields: never
                  Insert: {
                    "day": string,"entry_id"?: string | null,"id"?: string,"product_id"?: string | null,"said_at"?: string | null,"user_id": string,"whose": string
                  }
                  Update: {
                    "day"?: string,"entry_id"?: string | null,"id"?: string,"product_id"?: string | null,"said_at"?: string | null,"user_id"?: string,"whose"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "meta_written_user_id_entry_id_fkey"
      columns: ["user_id","entry_id"]
isOneToOne: false
      referencedRelation: "ledger_entries"
      referencedColumns: ["user_id","id"]
    },{
      foreignKeyName: "meta_written_user_id_product_id_fkey"
      columns: ["user_id","product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["user_id","id"]
    }
                  ]
                },"notices": {
                  Row: {
                    "created_at": string,"day": string,"guessed": boolean,"key": string,"kind": string,"n": number | null,"pushed_at": string | null,"seen_at": string | null,"test_id": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"day": string,"guessed"?: boolean,"key": string,"kind": string,"n"?: number | null,"pushed_at"?: string | null,"seen_at"?: string | null,"test_id"?: string | null,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"day"?: string,"guessed"?: boolean,"key"?: string,"kind"?: string,"n"?: number | null,"pushed_at"?: string | null,"seen_at"?: string | null,"test_id"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notices_user_id_test_id_fkey"
      columns: ["user_id","test_id"]
isOneToOne: false
      referencedRelation: "product_tests"
      referencedColumns: ["user_id","id"]
    }
                  ]
                },"observations": {
                  Row: {
                    "ads": number | null,"country": string,"created_at": string,"day": string,"found": boolean | null,"high": number | null,"low": number | null,"offers": number | null,"product_id": string,"rank": string | null,"source": string,"trend": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ads"?: number | null,"country": string,"created_at"?: string,"day": string,"found"?: boolean | null,"high"?: number | null,"low"?: number | null,"offers"?: number | null,"product_id": string,"rank"?: string | null,"source": string,"trend"?: string | null,"user_id"?: string
                  }
                  Update: {
                    "ads"?: number | null,"country"?: string,"created_at"?: string,"day"?: string,"found"?: boolean | null,"high"?: number | null,"low"?: number | null,"offers"?: number | null,"product_id"?: string,"rank"?: string | null,"source"?: string,"trend"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "observations_user_id_product_id_fkey"
      columns: ["user_id","product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["user_id","id"]
    }
                  ]
                },"orders": {
                  Row: {
                    "ad_number": number | null,"amount_minor": number,"campaign_id": string | null,"cancelled_on": string | null,"created_at": string,"delivered_on": string | null,"id": string,"note": string | null,"placed_on": string,"product_id": string,"returned_on": string | null,"shipped_on": string | null,"shop_number": string | null,"state": string,"supplier_number": string | null,"told_minor": number | null,"told_order": string | null,"told_product": string | null,"units": number,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ad_number"?: number | null,"amount_minor": number,"campaign_id"?: string | null,"cancelled_on"?: string | null,"created_at"?: string,"delivered_on"?: string | null,"id": string,"note"?: string | null,"placed_on": string,"product_id": string,"returned_on"?: string | null,"shipped_on"?: string | null,"shop_number"?: string | null,"state"?: string,"supplier_number"?: string | null,"told_minor"?: number | null,"told_order"?: string | null,"told_product"?: string | null,"units": number,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "ad_number"?: number | null,"amount_minor"?: number,"campaign_id"?: string | null,"cancelled_on"?: string | null,"created_at"?: string,"delivered_on"?: string | null,"id"?: string,"note"?: string | null,"placed_on"?: string,"product_id"?: string,"returned_on"?: string | null,"shipped_on"?: string | null,"shop_number"?: string | null,"state"?: string,"supplier_number"?: string | null,"told_minor"?: number | null,"told_order"?: string | null,"told_product"?: string | null,"units"?: number,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "orders_ad_fkey"
      columns: ["user_id","campaign_id","ad_number"]
isOneToOne: false
      referencedRelation: "ads"
      referencedColumns: ["user_id","campaign_id","number"]
    },{
      foreignKeyName: "orders_user_id_product_id_fkey"
      columns: ["user_id","product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["user_id","id"]
    }
                  ]
                },"product_checks": {
                  Row: {
                    "arrives": number | null,"back": number | null,"cost": number | null,"created_at": string,"dismissed_on": string | null,"dismissed_why": string | null,"fees": number | null,"name_there": string | null,"niche": string,"origin": string,"permit": string | null,"price": number | null,"product_id": string,"q_big": string | null,"q_brand": string | null,"q_home": string | null,"q_parts": string | null,"q_permit": string | null,"q_price": string | null,"q_video": string | null,"resells": boolean,"shipping": number | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "arrives"?: number | null,"back"?: number | null,"cost"?: number | null,"created_at"?: string,"dismissed_on"?: string | null,"dismissed_why"?: string | null,"fees"?: number | null,"name_there"?: string | null,"niche": string,"origin"?: string,"permit"?: string | null,"price"?: number | null,"product_id": string,"q_big"?: string | null,"q_brand"?: string | null,"q_home"?: string | null,"q_parts"?: string | null,"q_permit"?: string | null,"q_price"?: string | null,"q_video"?: string | null,"resells"?: boolean,"shipping"?: number | null,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "arrives"?: number | null,"back"?: number | null,"cost"?: number | null,"created_at"?: string,"dismissed_on"?: string | null,"dismissed_why"?: string | null,"fees"?: number | null,"name_there"?: string | null,"niche"?: string,"origin"?: string,"permit"?: string | null,"price"?: number | null,"product_id"?: string,"q_big"?: string | null,"q_brand"?: string | null,"q_home"?: string | null,"q_parts"?: string | null,"q_permit"?: string | null,"q_price"?: string | null,"q_video"?: string | null,"resells"?: boolean,"shipping"?: number | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "product_checks_user_id_product_id_fkey"
      columns: ["user_id","product_id"]
isOneToOne: true
      referencedRelation: "products"
      referencedColumns: ["user_id","id"]
    }
                  ]
                },"product_photos": {
                  Row: {
                    "created_at": string,"image": string,"product_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"image": string,"product_id": string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"image"?: string,"product_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "product_photos_user_id_product_id_fkey"
      columns: ["user_id","product_id"]
isOneToOne: true
      referencedRelation: "products"
      referencedColumns: ["user_id","id"]
    }
                  ]
                },"product_tests": {
                  Row: {
                    "ads_complete_to": string | null,"created_at": string,"daily": number,"id": string,"loss_limit": number,"own_budget": number | null,"product_id": string,"reason": string | null,"reason_note": string | null,"snapshot": NonNullable<Json>,"started_on": string,"stopped_on": string | null,"updated_at": string,"user_id": string,"verdict": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ads_complete_to"?: string | null,"created_at"?: string,"daily": number,"id": string,"loss_limit": number,"own_budget"?: number | null,"product_id": string,"reason"?: string | null,"reason_note"?: string | null,"snapshot": NonNullable<Json>,"started_on": string,"stopped_on"?: string | null,"updated_at"?: string,"user_id"?: string,"verdict": string
                  }
                  Update: {
                    "ads_complete_to"?: string | null,"created_at"?: string,"daily"?: number,"id"?: string,"loss_limit"?: number,"own_budget"?: number | null,"product_id"?: string,"reason"?: string | null,"reason_note"?: string | null,"snapshot"?: NonNullable<Json>,"started_on"?: string,"stopped_on"?: string | null,"updated_at"?: string,"user_id"?: string,"verdict"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "product_tests_user_id_product_id_fkey"
      columns: ["user_id","product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["user_id","id"]
    }
                  ]
                },"products": {
                  Row: {
                    "created_at": string,"id": string,"name": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id": string,"name": string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"name"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "country": string,"created_at": string,"display_name": string | null,"experience": string | null,"language": string,"main_currency": string,"max_loss_per_test": number | null,"monthly_test_budget": number | null,"niches_liked": (string)[],"niches_never": (string)[],"notify_details": boolean,"notify_done": boolean,"notify_late": boolean,"notify_limit": boolean,"notify_meta": boolean,"notify_shop": boolean,"notify_week": boolean,"onboarding_completed_at": string | null,"palette": string,"premium_interest_at": string | null,"quiet_from": string,"quiet_to": string,"sells_on": (string)[],"theme": string,"timezone": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "country"?: string,"created_at"?: string,"display_name"?: string | null,"experience"?: string | null,"language"?: string,"main_currency"?: string,"max_loss_per_test"?: number | null,"monthly_test_budget"?: number | null,"niches_liked"?: (string)[],"niches_never"?: (string)[],"notify_details"?: boolean,"notify_done"?: boolean,"notify_late"?: boolean,"notify_limit"?: boolean,"notify_meta"?: boolean,"notify_shop"?: boolean,"notify_week"?: boolean,"onboarding_completed_at"?: string | null,"palette"?: string,"premium_interest_at"?: string | null,"quiet_from"?: string,"quiet_to"?: string,"sells_on"?: (string)[],"theme"?: string,"timezone"?: string | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "country"?: string,"created_at"?: string,"display_name"?: string | null,"experience"?: string | null,"language"?: string,"main_currency"?: string,"max_loss_per_test"?: number | null,"monthly_test_budget"?: number | null,"niches_liked"?: (string)[],"niches_never"?: (string)[],"notify_details"?: boolean,"notify_done"?: boolean,"notify_late"?: boolean,"notify_limit"?: boolean,"notify_meta"?: boolean,"notify_shop"?: boolean,"notify_week"?: boolean,"onboarding_completed_at"?: string | null,"palette"?: string,"premium_interest_at"?: string | null,"quiet_from"?: string,"quiet_to"?: string,"sells_on"?: (string)[],"theme"?: string,"timezone"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"push_devices": {
                  Row: {
                    "auth": string,"created_at": string,"endpoint": string,"p256dh": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auth": string,"created_at"?: string,"endpoint": string,"p256dh": string,"user_id": string
                  }
                  Update: {
                    "auth"?: string,"created_at"?: string,"endpoint"?: string,"p256dh"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"shop_orders": {
                  Row: {
                    "currency": string,"day": string,"heard_at": string,"is_new": boolean,"like_order": string | null,"lines": NonNullable<Json>,"name": string,"number": number,"shop_order": string,"state": string,"state_day": string,"updated_at": string,"user_id": string,"waits": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "currency": string,"day": string,"heard_at"?: string,"is_new"?: boolean,"like_order"?: string | null,"lines": NonNullable<Json>,"name": string,"number": number,"shop_order": string,"state": string,"state_day": string,"updated_at": string,"user_id": string,"waits"?: string | null
                  }
                  Update: {
                    "currency"?: string,"day"?: string,"heard_at"?: string,"is_new"?: boolean,"like_order"?: string | null,"lines"?: NonNullable<Json>,"name"?: string,"number"?: number,"shop_order"?: string,"state"?: string,"state_day"?: string,"updated_at"?: string,"user_id"?: string,"waits"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "shop_orders_user_id_like_order_fkey"
      columns: ["user_id","like_order"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["user_id","id"]
    }
                  ]
                },"shop_products": {
                  Row: {
                    "product_id": string | null,"shop_product": string,"title": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "product_id"?: string | null,"shop_product": string,"title": string,"user_id": string
                  }
                  Update: {
                    "product_id"?: string | null,"shop_product"?: string,"title"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shop_products_user_id_product_id_fkey"
      columns: ["user_id","product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["user_id","id"]
    }
                  ]
                },"shops": {
                  Row: {
                    "address": string,"created_told_at": string | null,"domain": string | null,"has_key": boolean,"last_at": string | null,"not_sales": (number)[],"refused_at": string | null,"since": string,"updated_told_at": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string,"created_told_at"?: string | null,"domain"?: string | null,"has_key"?: boolean,"last_at"?: string | null,"not_sales"?: (number)[],"refused_at"?: string | null,"since"?: string,"updated_told_at"?: string | null,"user_id": string
                  }
                  Update: {
                    "address"?: string,"created_told_at"?: string | null,"domain"?: string | null,"has_key"?: boolean,"last_at"?: string | null,"not_sales"?: (number)[],"refused_at"?: string | null,"since"?: string,"updated_told_at"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"time_entries": {
                  Row: {
                    "created_at": string,"day": string,"id": string,"minutes": number,"product_id": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"day": string,"id": string,"minutes": number,"product_id"?: string | null,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"day"?: string,"id"?: string,"minutes"?: number,"product_id"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "time_entries_user_id_product_id_fkey"
      columns: ["user_id","product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["user_id","id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "add_entry":
{ Args: { "p_amount": number,"p_currency": string,"p_day": string,"p_id": string,"p_note"?: string,"p_order"?: string,"p_product"?: string,"p_rate"?: number,"p_type": string }; Returns: undefined
                           },
"assistant_status":
{ Args: Record<PropertyKey, never>; Returns: {
              "again_on": string,"drafts_again_on": string,"drafts_most": number,"drafts_used": number,"is_on": boolean,"most": number,"photos_again_on": string,"photos_most": number,"photos_used": number,"used": number
            }[]
                           },
"choose_meta":
{ Args: { "p_account": string,"p_currency": string,"p_name": string,"p_timezone": string,"p_user": string }; Returns: undefined
                           },
"close_draft":
{ Args: { "p_cost_micros": number,"p_outcome": string,"p_user": string }; Returns: undefined
                           },
"close_message":
{ Args: { "p_cost_micros": number,"p_outcome": string,"p_user": string }; Returns: undefined
                           },
"close_meta":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"close_photo":
{ Args: { "p_cost_micros": number,"p_outcome": string,"p_user": string }; Returns: undefined
                           },
"close_shop":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"complete_onboarding":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"correct_entry":
{ Args: { "p_amount"?: number,"p_currency"?: string,"p_day"?: string,"p_entry_id": string,"p_id"?: string,"p_note"?: string,"p_order"?: string,"p_product"?: string,"p_rate"?: number,"p_type"?: string }; Returns: undefined
                           },
"delete_my_account":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"due_meta":
{ Args: { "p_most": number }; Returns: string[]
                           },
"export_my_data":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"has_premium":
{ Args: { "p_user": string }; Returns: boolean
                           },
"hook_invited_only":
{ Args: { "event": Json }; Returns: Json
                           },
"import_orders":
{ Args: { "p_is_shop"?: boolean,"p_look"?: boolean,"p_orders": Json }; Returns: {
              "done": string,"id": string,"shipping": number
            }[]
                           },
"manage_assistant":
{ Args: { "p_cap_micros"?: number,"p_enabled"?: boolean }; Returns: {
              "drafts": number,"enabled": boolean,"messages": number,"monthly_cap_micros": number,"photos": number,"spent_micros": number
            }[]
                           },
"meta_apart":
{ Args: Record<PropertyKey, never>; Returns: {
              "day": string,"meta_minor": number,"noted_minor": number,"product_id": string
            }[]
                           },
"meta_key":
{ Args: { "p_user": string }; Returns: {
              "account": string,"currency": string,"from_day": string,"key": string,"until_day": string
            }[]
                           },
"meta_pending":
{ Args: Record<PropertyKey, never>; Returns: {
              "day": string,"main_minor": number,"product_id": string
            }[]
                           },
"meta_turn":
{ Args: { "p_user": string,"p_what": string }; Returns: string
                           },
"not_sales":
{ Args: { "p_numbers": (number)[] }; Returns: undefined
                           },
"open_shop":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"place_meta_ads":
{ Args: { "p_ads": (string)[],"p_number"?: number,"p_place": string,"p_product"?: string }; Returns: undefined
                           },
"read_notices":
{ Args: Record<PropertyKey, never>; Returns: {
              "created_at": string,
"day": string,
"guessed": boolean,
"key": string,
"kind": string,
"n": number | null,
"pushed_at": string | null,
"seen_at": string | null,
"test_id": string | null,
"user_id": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "notices"
        isOneToOne: false
        isSetofReturn: true
      } },
"refuse_shop":
{ Args: { "p_address": string }; Returns: undefined
                           },
"save_meta_key":
{ Args: { "p_ends_on": string,"p_key": string,"p_user": string }; Returns: undefined
                           },
"save_order":
{ Args: { "p_ad"?: number,"p_amount": number,"p_campaign"?: string,"p_id": string,"p_note"?: string,"p_placed_on": string,"p_product": string,"p_state"?: string,"p_state_day"?: string,"p_units": number }; Returns: undefined
                           },
"save_push":
{ Args: { "p_auth": string,"p_endpoint": string,"p_p256dh": string }; Returns: undefined
                           },
"save_shop_key":
{ Args: { "p_key": string }; Returns: undefined
                           },
"set_order_state":
{ Args: { "p_day": string,"p_from"?: string,"p_order_id": string,"p_state": string }; Returns: undefined
                           },
"shop_key":
{ Args: { "p_address": string }; Returns: {
              "key": string,"takes": boolean
            }[]
                           },
"shop_row":
{ Args: Record<PropertyKey, never>; Returns: {
              "name": string,"number": number,"state": string
            }[]
                           },
"stop_meta":
{ Args: { "p_user": string }; Returns: undefined
                           },
"take_draft":
{ Args: { "p_user": string }; Returns: string
                           },
"take_message":
{ Args: { "p_user": string }; Returns: string
                           },
"take_meta":
{ Args: { "p_account": string,"p_ads": Json,"p_at": string,"p_trouble": boolean,"p_user": string }; Returns: undefined
                           },
"take_photo":
{ Args: { "p_user": string }; Returns: string
                           },
"take_pushes":
{ Args: { "p_now"?: string }; Returns: {
              "auth": string,"day": string,"details": boolean,"endpoint": string,"guessed": boolean,"kind": string,"language": string,"loss_limit": number,"n": number,"name": string,"p256dh": string,"product_id": string,"spent": number,"test_id": string
            }[]
                           },
"take_shop_order":
{ Args: { "p_address": string,"p_domain": string,"p_number": number,"p_order": Json,"p_topic": string }; Returns: string
                           },
"tell_meta_days":
{ Args: { "p_answer": string,"p_days": (string)[],"p_product": string }; Returns: undefined
                           },
"tell_product":
{ Args: { "p_product": string,"p_shop_product": string }; Returns: number
                           },
"tell_same":
{ Args: { "p_is_same": boolean,"p_shop_order": string }; Returns: undefined
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
