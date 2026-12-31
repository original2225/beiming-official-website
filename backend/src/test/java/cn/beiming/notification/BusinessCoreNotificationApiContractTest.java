package cn.beiming.notification;

import cn.beiming.core.BusinessCoreServiceApplication;
import org.springframework.boot.test.context.SpringBootTest;

@SpringBootTest(classes = BusinessCoreServiceApplication.class, properties = {"server.port=8130", "notification.auth.stub-tokens-enabled=true"})
class BusinessCoreNotificationApiContractTest extends BusinessCoreNotificationContractCases {
}
