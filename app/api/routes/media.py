import warnings
from io import BytesIO
from pathlib import Path
from typing import Annotated, Literal
from uuid import uuid4

from fastapi import APIRouter, File, HTTPException, Response, UploadFile
from fastapi import Path as PathParam
from fastapi.responses import FileResponse
from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy import select
from starlette.concurrency import run_in_threadpool

from app.api.dependencies import CurrentUser, OptionalUser
from app.api.routes.community import DB
from app.core.config import settings
from app.models.community import Post
from app.models.experiences import PassportEntry
from app.models.features import Media, PostImage
from app.schemas.features import MediaResponse
from app.services.features import media_response

router = APIRouter(tags=["Photos"])
MAX_BYTES = 8 * 1024 * 1024
MediaID = Annotated[str, PathParam(pattern=r"^[0-9a-f]{32}$")]


def convert_image(data):
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(BytesIO(data)) as image:
                if image.format not in {"JPEG", "PNG", "WEBP"} or getattr(
                    image, "is_animated", False
                ):
                    raise HTTPException(
                        415, "정적인 JPEG, PNG, WebP 사진만 업로드할 수 있습니다."
                    )
                if image.width * image.height > 16000000:
                    raise HTTPException(
                        413, "사진 해상도는 1600만 픽셀 이하여야 합니다."
                    )
                converted = ImageOps.exif_transpose(image).convert(
                    "RGBA" if "A" in image.getbands() else "RGB"
                )
                converted.thumbnail((2560, 2560))
                output = BytesIO()
                converted.save(output, format="WEBP", quality=85)
                return output.getvalue(), converted.width, converted.height
    except (
        UnidentifiedImageError,
        OSError,
        ValueError,
        Image.DecompressionBombError,
        Image.DecompressionBombWarning,
    ) as exc:
        raise HTTPException(415, "올바른 이미지 파일을 선택해주세요.") from exc


@router.post("/uploads", response_model=MediaResponse, status_code=201)
async def upload_photo(
    user: CurrentUser,
    db: DB,
    file: Annotated[UploadFile, File()],
    visibility: Literal["public", "private"] = "public",
):
    try:
        chunks = []
        total = 0
        while True:
            chunk = await file.read(1024 * 1024)
            if not chunk:
                break
            total += len(chunk)
            if total > MAX_BYTES:
                raise HTTPException(413, "사진 한 장은 8MB 이하여야 합니다.")
            chunks.append(chunk)
        data, width, height = await run_in_threadpool(convert_image, b"".join(chunks))
    finally:
        await file.close()
    media = Media(
        id=uuid4().hex,
        owner_id=user.id,
        width=width,
        height=height,
        visibility=visibility,
    )
    folder = Path(settings.MEDIA_ROOT)
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"{media.id}.webp"
    await run_in_threadpool(path.write_bytes, data)
    try:
        db.add(media)
        await db.commit()
    except Exception:
        path.unlink(missing_ok=True)
        raise
    return media_response(media)


@router.get("/media/{media_id}")
async def get_photo(media_id: MediaID, db: DB, user: OptionalUser):
    media = await db.get(Media, media_id)
    path = Path(settings.MEDIA_ROOT) / f"{media_id}.webp"
    if (
        media is None
        or not path.is_file()
        or (
            media.visibility == "private"
            and (user is None or user.id != media.owner_id)
        )
    ):
        raise HTTPException(404, "사진을 찾을 수 없습니다.")
    linked = await db.scalar(
        select(PostImage.post_id).where(PostImage.media_id == media_id).limit(1)
    )
    public_link = await db.scalar(
        select(Post.id)
        .join(PostImage, PostImage.post_id == Post.id)
        .where(PostImage.media_id == media_id, Post.is_hidden.is_(False))
        .limit(1)
    )
    if linked and public_link is None:
        raise HTTPException(404, "사진을 찾을 수 없습니다.")
    return FileResponse(
        path,
        media_type="image/webp",
        headers={
            "Cache-Control": "private, no-store"
            if media.visibility == "private"
            else "public, max-age=86400",
            "Vary": "Authorization",
        },
    )


@router.delete("/uploads/{media_id}", status_code=204)
async def delete_photo(media_id: MediaID, user: CurrentUser, db: DB):
    media = await db.scalar(select(Media).where(Media.id == media_id).with_for_update())
    if media is None:
        raise HTTPException(404, "사진을 찾을 수 없습니다.")
    if media.owner_id != user.id:
        raise HTTPException(403, "직접 업로드한 사진만 삭제할 수 있습니다.")
    if await db.scalar(
        select(PostImage.post_id).where(PostImage.media_id == media_id).limit(1)
    ):
        raise HTTPException(
            409, "게시글에서 사용 중인 사진입니다. 첨부를 먼저 해제해주세요."
        )
    if await db.scalar(
        select(PassportEntry.id).where(PassportEntry.cover_id == media_id).limit(1)
    ):
        raise HTTPException(409, "공연 패스포트에서 사용 중인 사진입니다.")
    await db.delete(media)
    await db.commit()
    (Path(settings.MEDIA_ROOT) / f"{media_id}.webp").unlink(missing_ok=True)
    return Response(status_code=204)
