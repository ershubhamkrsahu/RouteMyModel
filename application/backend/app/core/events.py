import json
from typing import Any, Protocol

from aiokafka import AIOKafkaProducer

from app.core.config import settings


class EventPublisher(Protocol):
    async def publish(self, topic: str, key: str, payload: dict[str, Any]) -> None: ...


class KafkaEventPublisher:
    def __init__(self, bootstrap_servers: str) -> None:
        self._bootstrap_servers = bootstrap_servers

    async def publish(self, topic: str, key: str, payload: dict[str, Any]) -> None:
        producer = AIOKafkaProducer(bootstrap_servers=self._bootstrap_servers)
        await producer.start()
        try:
            await producer.send_and_wait(
                topic,
                key=key.encode("utf-8"),
                value=json.dumps(payload).encode("utf-8"),
            )
        finally:
            await producer.stop()


def get_event_publisher() -> EventPublisher:
    return KafkaEventPublisher(bootstrap_servers=settings.kafka_bootstrap_servers)
