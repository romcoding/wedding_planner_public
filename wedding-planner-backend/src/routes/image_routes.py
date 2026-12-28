import uuid
from fastapi import APIRouter, Request, Depends, HTTPException
from pydantic import BaseModel
from middleware import get_db, get_wedding

from db import row_to_dict, rows_to_list

router = APIRouter()

# Pictures are shrunk in the browser and stored as data URLs (there is no object
# storage yet), so keep each one, and the number of them, small.
MAX_IMAGE_CHARS = 700_000
MAX_STORED_IMAGES = 60


class ImageBody(BaseModel):
    file_url: str
    filename: str | None = None
    original_filename: str | None = None
    mime_type: str | None = None
    size: int | None = None
    category: str | None = None
    is_public: bool | None = False


@router.get("/api/images")
async def list_images(
    wedding: dict = Depends(get_wedding),
    request: Request = None,
):
    db = await get_db(request)
    result = await db.prepare(
        "SELECT * FROM images WHERE wedding_id = ? ORDER BY created_at DESC"
    ).bind(wedding["id"]).all()
    return rows_to_list(result)


@router.post("/api/images", status_code=201)
async def create_image(
    body: ImageBody,
    wedding: dict = Depends(get_wedding),
    request: Request = None,
):
    db = await get_db(request)
    if len(body.file_url) > MAX_IMAGE_CHARS:
        raise HTTPException(413, "This image is too large. Please use a smaller one.")
    if body.file_url.startswith("data:"):
        if not body.file_url.startswith(("data:image/jpeg;", "data:image/webp;", "data:image/png;")):
            raise HTTPException(400, "Unsupported image type")
        stored = row_to_dict(await db.prepare(
            "SELECT COUNT(*) AS n FROM images WHERE wedding_id = ? AND file_url LIKE 'data:%'"
        ).bind(wedding["id"]).first()) or {}
        if (stored.get("n") or 0) >= MAX_STORED_IMAGES:
            raise HTTPException(400, f"You can store up to {MAX_STORED_IMAGES} pictures.")
    img_id = str(uuid.uuid4())
    await db.prepare(
        "INSERT INTO images (id, wedding_id, filename, original_filename, file_url, mime_type, size, "
        "category, is_public, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))"
    ).bind(
        img_id, wedding["id"], body.filename or body.original_filename or "image", body.original_filename,
        body.file_url, body.mime_type, body.size, body.category, int(body.is_public or 0),
    ).run()
    img = await db.prepare(
        "SELECT * FROM images WHERE id = ? AND wedding_id = ?"
    ).bind(img_id, wedding["id"]).first()
    if not img:
        raise HTTPException(500, "Failed to create image")
    return row_to_dict(img)


@router.get("/api/images/{image_id}")
async def get_image(
    image_id: str,
    wedding: dict = Depends(get_wedding),
    request: Request = None,
):
    db = await get_db(request)
    img = await db.prepare(
        "SELECT * FROM images WHERE id = ? AND wedding_id = ?"
    ).bind(image_id, wedding["id"]).first()
    if not img:
        raise HTTPException(404, "Image not found")
    return row_to_dict(img)


@router.delete("/api/images/{image_id}")
async def delete_image(
    image_id: str,
    wedding: dict = Depends(get_wedding),
    request: Request = None,
):
    db = await get_db(request)
    img = await db.prepare(
        "SELECT id FROM images WHERE id = ? AND wedding_id = ?"
    ).bind(image_id, wedding["id"]).first()
    if not img:
        raise HTTPException(404, "Image not found")
    await db.prepare(
        "DELETE FROM images WHERE id = ? AND wedding_id = ?"
    ).bind(image_id, wedding["id"]).run()
    return {"message": "Image deleted"}
