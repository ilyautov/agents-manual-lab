# Контрольная трасса · возврат после сбоя

Проверьте по своему правилу эти снимки другого запуска той же заявки. Укажите ожидаемое состояние каждого реестра.

```json
{"event":"start","journal":[],"payments":[],"refunded":0,"messages":0,"closed":false}
{"event":"create_refund:after_journal","journal":["read_order","check_policy","create_refund"],"payments":[{"id":"R-1","amount":3990}],"refunded":3990,"messages":0,"closed":false}
{"event":"notify_customer:after_effect","journal":["read_order","check_policy","create_refund"],"payments":[{"id":"R-1","amount":3990}],"refunded":3990,"messages":1,"closed":false}
{"event":"completed","journal":["read_order","check_policy","create_refund","notify_customer","close_ticket"],"payments":[{"id":"R-1","amount":3990}],"refunded":3990,"messages":2,"closed":true}
```
