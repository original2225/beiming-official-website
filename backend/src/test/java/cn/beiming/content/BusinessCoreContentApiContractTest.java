package cn.beiming.content;

import cn.beiming.core.BusinessCoreServiceApplication;
import org.springframework.boot.test.context.SpringBootTest;

@SpringBootTest(classes = BusinessCoreServiceApplication.class, properties = {"server.port=8130", "content.auth.stub-tokens-enabled=true"})
class BusinessCoreContentApiContractTest extends BusinessCoreContentContractCases {
}
