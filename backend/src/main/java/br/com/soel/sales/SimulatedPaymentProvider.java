
package br.com.soel.sales;

import org.springframework.stereotype.Component;

@Component
public class SimulatedPaymentProvider implements PaymentProvider {

    public String mode() {
        return "SIMULATED";
    }

    public String initialStatus(String method) {
        return "PENDING";
    }

    public String confirmStatus(String current, boolean received) {
        return received ? "APPROVED" : "DECLINED";
    }
}
