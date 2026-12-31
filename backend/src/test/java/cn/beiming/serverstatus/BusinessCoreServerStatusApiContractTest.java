package cn.beiming.serverstatus;

import cn.beiming.core.BusinessCoreServiceApplication;
import org.springframework.boot.test.context.SpringBootTest;

@SpringBootTest(classes = BusinessCoreServiceApplication.class, properties = {"server.port=8130", "server-status.auth.stub-tokens-enabled=true"})
class BusinessCoreServerStatusApiContractTest extends BusinessCoreServerStatusContractCases {
}
