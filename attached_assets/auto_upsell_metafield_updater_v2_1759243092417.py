import requests

# === CONFIGURATION ===
SHOP_DOMAIN = "your-store.myshopify.com"  # Replace with your store domain
API_TOKEN = "your-api-token"  # Replace with your Admin API token

HEADERS = {
    "X-Shopify-Access-Token": API_TOKEN,
    "Content-Type": "application/json"
}

# Tag-to-GID mapping (model → Collection GID)
TAG_TO_GID = {
    "FORERUNNER645": "gid://shopify/Collection/678277742975",
    "GALAXYWATCHULTRA": "gid://shopify/Collection/646077940095",
    "APPLEWATCH": "gid://shopify/Collection/646072631679"
    # Add more mappings here...
}

# === MAIN SCRIPT ===

def get_all_products():
    """Fetch all products (paginated)"""
    products = []
    url = f"https://{SHOP_DOMAIN}/admin/api/2023-07/products.json?limit=250"

    while url:
        resp = requests.get(url, headers=HEADERS)
        data = resp.json()
        products.extend(data.get("products", []))
        link_header = resp.headers.get("Link", "")
        url = None
        if "rel=\"next\"" in link_header:
            parts = link_header.split(",")
            for part in parts:
                if 'rel="next"' in part:
                    url = part.split(";")[0].strip(" <>")
    return products

def get_product_metafields(product_id):
    url = f"https://{SHOP_DOMAIN}/admin/api/2023-07/products/{product_id}/metafields.json"
    resp = requests.get(url, headers=HEADERS)
    return resp.json().get("metafields", [])

def write_upsell_metafield(product_id, gid):
    url = f"https://{SHOP_DOMAIN}/admin/api/2023-07/products/{product_id}/metafields.json"
    payload = {
        "metafield": {
            "namespace": "custom",
            "key": "upsell_collection",
            "type": "list.collection_reference",
            "value": [gid]
        }
    }
    resp = requests.post(url, headers=HEADERS, json=payload)
    if resp.status_code == 201:
        print(f"✅ Added metafield to product {product_id}")
    else:
        print(f"❌ Failed to add metafield to {product_id}: {resp.status_code} - {resp.text}")

def extract_model_tag(tags):
    """Find model tag from list of tags (not brand or Strap)"""
    excluded = {"Strap", "Straps", "Garmin", "Samsung", "Apple", "Huawei", "Xiaomi", "Fitbit", "Google", "Brand"}
    for tag in tags:
        if tag and tag not in excluded and not tag.startswith("UPSELL-"):
            return tag
    return None

def product_has_upsell_metafield(metafields):
    for mf in metafields:
        if mf["namespace"] == "custom" and mf["key"] == "upsell_collection":
            return True
    return False

def run():
    products = get_all_products()
    print(f"🔍 Checking {len(products)} products...")
    missing_models = set()

    for product in products:
        product_id = product["id"]
        title = product.get("title", "Unnamed Product")
        tags = [tag.strip() for tag in product.get("tags", "").split(",")]

        if not any("Strap" in tag for tag in tags):
            continue  # Not a strap product

        model_tag = extract_model_tag(tags)
        if not model_tag:
            continue  # Can't determine model

        metafields = get_product_metafields(product_id)
        if product_has_upsell_metafield(metafields):
            continue  # Already has metafield

        gid = TAG_TO_GID.get(model_tag)
        if gid:
            write_upsell_metafield(product_id, gid)
        else:
            print(f"⚠️ Missing UPSELL-{model_tag} mapping for product {product_id} ({title})")
            missing_models.add(model_tag)

    if missing_models:
        print("\n📋 Models with missing upsell collections:")
        for model in sorted(missing_models):
            print(f"- UPSELL-{model}")

if __name__ == "__main__":
    run()
