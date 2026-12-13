class Latop:
    storage_type="ssd"

    def __init__(self , ram , storage ):
        self.ram= ram 
        self.storage=storage


    def get_info(self):
        print(f"ram of the Latop is {self.ram} ans the storage of the laptop is {self.storalege}teh type of storag is {self.storage_type}")


l1=Latop("500gb","1TB")
l2=Latop("250gb","2TB")

l1.get_info()