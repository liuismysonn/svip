from __future__ import annotations

import io

from src.core.config import get_settings
from loguru import logger

# MinIO 是可选依赖（本项目定位为"无需 Docker"轻量启动）。
# 未安装 minio 包时，应用仍能正常启动，仅文件存储相关功能不可用。
try:
    from minio import Minio
except ImportError:  # pragma: no cover - 取决于部署环境是否安装 minio
    Minio = None  # type: ignore[assignment,misc]


# 获取配置
settings = get_settings()

# 创建 MinIO 客户端（仅在依赖可用时）
_minio_client = None
if Minio is not None:
    try:
        _minio_client = Minio(
            settings.MINIO_ENDPOINT,
            access_key=settings.MINIO_ACCESS_KEY,
            secret_key=settings.MINIO_SECRET_KEY,
            secure=settings.MINIO_SECURE,
        )
    except Exception as e:  # pragma: no cover - 依赖已装但配置异常
        logger.warning(f"MinIO 客户端初始化失败：{e}")


def _require_client():
    """返回 MinIO 客户端；不可用时抛出清晰的错误提示。"""
    if _minio_client is None:
        raise RuntimeError(
            "文件存储功能不可用：未安装 minio 依赖或初始化失败。"
            "可执行 pip install minio 并确保 MinIO 服务可访问。"
        )
    return _minio_client


# 暴露 MinIO 客户端实例
def get_minio_client():
    """
    FastAPI Depends 注入用。
    直接返回模块级别的 MinIO 客户端实例，不需要每次创建新实例。
    """
    return _require_client()


# 保证桶的存在，如果不存在则创建； 再项目的启动周期中调用
def ensure_bucket_exists() -> None:
    """
    确保桶的存在，如果不存在则创建。
    """
    client = _require_client()
    b = client.bucket_exists(settings.MINIO_BUCKET)
    logger.info(f"检查桶 {settings.MINIO_BUCKET} 是否存在：{b}")
    if not b:
        client.make_bucket(bucket_name=settings.MINIO_BUCKET)


# 上传文件到 MinIO 桶； 接受文件流和文件名作为参数
def upload_file(object_name: str, data: bytes,
                content_type: str = "application/octet-stream") -> str:
    """
    上传文件到 MinIO 桶。

    :param object_name: 文件名，用于在 MinIO 桶中唯一标识文件。
    :param data: 文件内容。
    :param content_type: 文件内容类型，默认值为 "application/octet-stream"。
    :return: 文件名
    """

    _require_client().put_object(bucket_name=settings.MINIO_BUCKET,
                             object_name=object_name,
                             data=io.BytesIO(data),
                             content_type=content_type,
                             length=len(data))

    return object_name



def download_file(object_name: str) -> bytes:
    """
    从 MinIO 桶下载文件。
    :param object_name: 文件名
    :return: 文件字节内容
    """
    resp = _require_client().get_object(bucket_name=settings.MINIO_BUCKET,
                             object_name=object_name)

    try:
        return resp.read()
    except Exception as e:
        logger.error(f"下载文件 {object_name} 失败：{e}")
        raise e
    finally:
        resp.close() # 关闭响应流
        resp.release_conn() # 释放连接


def delete_object(object_name: str) -> None:
    """
    从 MinIO 桶删除文件。
    :param object_name: 文件名，用于在 MinIO 桶中唯一标识文件。
    """
    _require_client().remove_object(bucket_name=settings.MINIO_BUCKET,
                             object_name=object_name)
    logger.info(f"删除文件 {object_name} 成功")
