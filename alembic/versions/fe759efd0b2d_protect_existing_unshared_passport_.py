"""protect existing unshared passport covers

Revision ID: fe759efd0b2d
Revises: a42afa8612df
Create Date: 2026-10-14 04:08:36.668250

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "fe759efd0b2d"
down_revision: Union[str, Sequence[str], None] = "a42afa8612df"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.execute(
        "UPDATE media SET visibility='private' WHERE id IN (SELECT cover_id FROM passport_entries WHERE cover_id IS NOT NULL) AND NOT EXISTS (SELECT 1 FROM post_images WHERE post_images.media_id=media.id)"
    )
    op.create_check_constraint(
        "ck_media_visibility", "media", "visibility IN ('public', 'private')"
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_constraint("ck_media_visibility", "media", type_="check")
    # Do not silently republish private images when rolling back.
